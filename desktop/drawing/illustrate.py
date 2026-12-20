"""Offline SDXL worker. A single process shares the checkpoint across the panels of one job."""
import os, sys, json, math
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
import torch
from PIL import Image, ImageOps
from diffusers import StableDiffusionXLPipeline, StableDiffusionXLImg2ImgPipeline, DPMSolverMultistepScheduler

def progress(phase,fraction):
    print(json.dumps([phase,fraction]),flush=True)

def load(job):
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU unavailable")
    pipe=StableDiffusionXLPipeline.from_single_file(job["checkpoint"],config=job["config"],local_files_only=True,torch_dtype=torch.float16,add_watermarker=False)
    pipe.scheduler=DPMSolverMultistepScheduler.from_config(pipe.scheduler.config,algorithm_type="dpmsolver++",use_karras_sigmas=True)
    pipe.set_progress_bar_config(disable=True)
    pipe.to("cuda")
    return pipe

def adapters(pipe,paths):
    loaded={}
    for path in paths:
        if path not in loaded:
            key="adapter"+str(len(loaded))
            pipe.load_lora_weights(os.path.dirname(path),weight_name=os.path.basename(path),adapter_name=key,local_files_only=True,use_safetensors=True)
            if not any(key in keys for keys in pipe.get_list_adapters().values()):
                raise RuntimeError("Incompatible LoRA: "+os.path.basename(path))
            loaded[path]=key
    return loaded

def activate(pipe,loaded,layers):
    weights={loaded[l["path"]]:l["weight"] for l in layers if l["weight"]}
    if weights:
        pipe.enable_lora()
        pipe.set_adapters(list(weights),adapter_weights=list(weights.values()))
    elif loaded:
        pipe.disable_lora()

@torch.no_grad()
def condition(pipe, positive, negative):
    """Preserve tokens beyond CLIP's first window, including long character descriptions."""
    pairs = [(pipe.tokenizer, pipe.text_encoder), (pipe.tokenizer_2, pipe.text_encoder_2)]
    tokens = [[tok.encode(text, add_special_tokens=False, verbose=False)
               for text in (positive, negative)] for tok, _ in pairs]
    size = min(tok.model_max_length for tok, _ in pairs) - 2
    count = max(1, max(math.ceil(len(ids)/size) for pair in tokens for ids in pair))
    if count == 1:
        return dict(prompt=positive, negative_prompt=negative)
    if count > 12:
        raise ValueError("提示词超过 12 个 CLIP 窗口，请缩短角色与画格描述")
    hidden = []
    for (tok, encoder), pair in zip(pairs, tokens):
        rows = []
        for ids in pair:
            for idx in range(count):
                part = ids[idx*size:(idx+1)*size]
                rows.append([tok.bos_token_id, *part, tok.eos_token_id] + [tok.pad_token_id]*(size-len(part)))
        enc = encoder(torch.tensor(rows, device=encoder.device), output_hidden_states=True)
        hidden.append(enc.hidden_states[-2].reshape(2, count*(size+2), -1))
    embed = torch.cat(hidden, dim=-1).to(dtype=pipe.unet.dtype)
    pooled = enc.text_embeds.reshape(2, count, -1)
    lengths = torch.tensor([[max(0,min(size,len(ids)-i*size)) for i in range(count)]
                            for ids in tokens[-1]], device=pooled.device)
    lengths[:,0].clamp_(min=1)
    avg = (pooled.float()*lengths.unsqueeze(-1)).sum(1)/lengths.sum(1,keepdim=True)
    avg = avg.to(dtype=embed.dtype)
    return dict(prompt_embeds=embed[:1], negative_prompt_embeds=embed[1:],
                pooled_prompt_embeds=avg[:1], negative_pooled_prompt_embeds=avg[1:])


def retain_ink(reference, generated):
    """Preserve fine ink, halftones and the darkest/lightest areas of grayscale pages."""
    from PIL import ImageFilter
    import numpy as np
    ink = np.asarray(reference.convert('L'), dtype=np.float32)
    def tone(im):
        return np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(2.1)), dtype=np.float32)
    delta = np.clip(tone(generated)-tone(reference), -34, 34)
    weight = np.minimum(1, np.minimum(ink,255-ink)/32)
    return Image.fromarray(np.clip(ink+delta*weight,0,255).round().astype('uint8')).convert('RGB')


@torch.no_grad()
def regional(pipe, loaded, frame, negative, w, h, params):
    # Denoise one shared latent. Each side has its own CLIP and UNet adapters.
    sides = frame["regions"]
    inputs = []
    for side in sides:
        activate(pipe, loaded, side["layers"])
        cond = condition(pipe, side["prompt"], ", ".join(filter(None,[negative,side.get("exclude")])))
        pos, neg, pool, negpool = pipe.encode_prompt(**{"prompt":None,**cond})
        inputs.append((torch.cat([neg,pos]),torch.cat([negpool,pool])))
    forward = pipe.unet.forward
    def predict(sample,timestep,**kw):
        parts=[]
        for side,(tokens,pool) in zip(sides, inputs):
            activate(pipe,loaded,side["layers"])
            args={**kw,"encoder_hidden_states":tokens,
                  "added_cond_kwargs":{**kw["added_cond_kwargs"],"text_embeds":pool}}
            parts.append(forward(sample,timestep,**args)[0])
        width=sample.shape[-1]
        x=(torch.arange(width,device=sample.device)+.5)/width
        mask=((x-frame["split"])/.14+.5).clamp(0,1)
        mask=(mask*mask*(3-2*mask)).to(parts[0].dtype)
        return (torch.lerp(parts[0],parts[1],mask),)
    pipe.unet.forward=predict
    try:
        return pipe(width=w,height=h,**params).images[0]
    finally:
        pipe.unet.forward=forward


def render(job):
    pipe=load(job)
    frames=job["frames"]
    loaded=adapters(pipe,[l["path"] for f in frames for part in [f,*f.get("regions",[])] for l in part["layers"]])
    base=Image.open(job["source"]).convert("RGB") if job.get("source") else None
    out=base.copy() if base is not None else Image.new("RGB",(1024,1536),"white")
    for i,frame in enumerate(frames):
        activate(pipe,loaded,frame["layers"])
        x,y,r,b=frame["box"]
        ratio=max(.4,min(2.5,(r-x)/(b-y)))
        w,h=[64*round(14*math.sqrt(v)) for v in (ratio,1/ratio)]
        if frame.get("regions") and not base:
            w=64*round(16*math.sqrt(ratio))
            h=64*round(16/math.sqrt(ratio))
        def callback(p,s,t,kwargs):
            if s%2==0:progress(f"Illustrious · {i+1}/{len(frames)} · {s+1}/{p.num_timesteps}",(i+(s+1)/p.num_timesteps)/len(frames))
            return kwargs
        negative=", ".join(filter(None,[job["negative"],frame.get("exclude")]))
        params=dict(**condition(pipe,frame["prompt"],negative),num_inference_steps=job["steps"],guidance_scale=5.5,generator=torch.Generator("cuda").manual_seed(frame.get("seed",job["seed"]+i)),callback_on_step_end=callback)
        if frame.get("regions") and not base:
            img=regional(pipe,loaded,frame,negative,w,h,params)
        elif base:
            ref=base.crop((x,y,r,b)).resize((w,h),Image.Resampling.LANCZOS)
            imgpipe=StableDiffusionXLImg2ImgPipeline(**pipe.components,add_watermarker=False)
            imgpipe.set_progress_bar_config(disable=True)
            img=imgpipe(image=ref,strength=max(1/job["steps"],job["strength"]),**params).images[0]
        else:
            img=pipe(width=w,height=h,**params).images[0]
        if base:
            img=img.resize((r-x,b-y),Image.Resampling.LANCZOS)
            if job.get("retainInk"):
                img=retain_ink(base.crop((x,y,r,b)),img)
        else:
            img=ImageOps.fit(img,(r-x,b-y),Image.Resampling.LANCZOS)
        out.paste(img,(x,y))
    out.convert("RGBA").save(job["output"])

if __name__=="__main__":
    render(json.load(sys.stdin))



