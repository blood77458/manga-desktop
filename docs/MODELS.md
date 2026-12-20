# 模型下载与离线安装

[下载 Windows 安装包](https://github.com/blood77458/manga-desktop/releases/latest) · [返回使用手册](../README.md)

安装包带有 [MossInfer](https://github.com/AIGCPP/mossimage.cpp) 和 [llama.cpp](https://github.com/ggml-org/llama.cpp) 运行程序。Git 仓库和 Release 不含模型权重。仅编辑分镜、排字、导出时无需安装模型。

## 直接使用离线包

1. 安装画序后，退出程序。将单独提供的 `MangaDesktopData-0.1.5.zip` 解压到 `MangaDesktop.exe` 所在文件夹。建议使用短路径和 NTFS 磁盘，压缩包与解压目录在同一磁盘时预留 150 GB。请勿覆盖自己的模型目录。
2. 如果解压到其他位置，在「全局设置 → 模型路径」将模型数据根目录指向解压出的 `MangaDesktopData`。旧版用户检查各行是否仍指定了其他目录，按需恢复默认后刷新。
3. 在「本机模型中心」选择一个编剧版本，分别对编剧模型和 MOSS 点「校验本地文件」。首次校验要读取数十 GB，请等待完成。离线包不带其他电脑生成的校验缓存。
4. 在「本作配置」选择绘制引擎。MOSS 可直接用于整页绘制。使用 SDXL 时选一个底模，按需加入兼容 LoRA。首次使用新 LoRA 请核对类别及触发词。离线包不包含个人的分类记录、账号、作品或全局偏好。

```text
MangaDesktop.exe
MangaDesktopData/
├── models/
│   ├── moss/
│   ├── moss-edit/
│   ├── llama/
│   ├── llama-huihui-v1/
│   ├── llama-felldude-q8/
│   └── llama-heretic-bf16/
├── moss-loras/
└── illustrious/
    ├── checkpoints/
    ├── config/
    ├── loras/
    └── venv/Scripts/python.exe
```

## 按需下载

可在「全局设置 → 本机模型中心」直接下载 MOSS 和支持在线安装的编剧版本。手动下载时，请按[主清单](../desktop/models/catalog.json)和[可选清单](../desktop/models/alternatives.json)中的 revision、文件名和相对路径保存。主清单的 llama 项对应 Felldude。每个编剧版本均需配套的视觉投影文件。无需下载整个 GGUF 仓库。

| 用途 | 下载来源与文件 | 相对位置 |
| --- | --- | --- |
| 漫画绘制 | [OpenMOSS-Team/MOSS-Image-SFT](https://huggingface.co/OpenMOSS-Team/MOSS-Image-SFT/tree/f972bd4b4b9e3852133cc5da954d87bc32cd8fb9)，保留清单中全部子目录 | `models/moss/` |
| 可选图片引导 | [chinoll/Moss-Image-Edit](https://huggingface.co/chinoll/Moss-Image-Edit/tree/main) 的 `adapter_model.safetensors`，297382216 字节 | `models/moss-edit/` |
| 原版 Q4 | [unsloth/Qwen3-VL-4B-Instruct-GGUF](https://huggingface.co/unsloth/Qwen3-VL-4B-Instruct-GGUF/tree/00c00da0690c4b14b5539b02c4ea5d7c9102b35e)，Q4_K_M 和 mmproj-F16 | `models/llama/` |
| Huihui Q4 | [noctrex/Huihui-Qwen3-VL-4B-Instruct-abliterated-GGUF](https://huggingface.co/noctrex/Huihui-Qwen3-VL-4B-Instruct-abliterated-GGUF/tree/0e204140ef43727fb4ee4d4bbd88c948c64719df)，Q4_K_M 和 mmproj-F16 | `models/llama-huihui-v1/` |
| Felldude Q8 | [mradermacher/Qwen3-VL-4B-Instruct-Uncensored-GGUF](https://huggingface.co/mradermacher/Qwen3-VL-4B-Instruct-Uncensored-GGUF/tree/a7d151012b3048e51e38c4c68ea4dca12ddd023c)，Q8_0 和同仓库 mmproj-f16 | `models/llama-felldude-q8/` |
| Heretic 2.1 BF16 | 本地转换版 `Heretic2.1-BF16.gguf`，搭配原版 mmproj-F16。仅从独立离线包导入，未找到与清单哈希一致的公开 GGUF。没有该文件可选原版 Q4 | `models/llama-heretic-bf16/` |
| SDXL 配置 | [stabilityai/stable-diffusion-xl-base-1.0](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/tree/main)，保留 model_index.json、scheduler、两个 text_encoder、两个 tokenizer、unet、vae 的配置与词表，使用单文件底模时无需该仓库的权重 | `illustrious/config/` |
| SDXL 底模 | [Nova Anime XL IL V160 镜像](https://huggingface.co/blushh/nova-anime-xl-il-v16-sdxl/tree/main) 的 `novaAnimeXL_ilV160.safetensors` 或 [WAI Illustrious V14 镜像](https://huggingface.co/nyanntama/WAI-NSFW-illustrious-SDXL/tree/main) 的 `waiNSFWIllustrious_v140.safetensors` | `illustrious/checkpoints/` |

## 可选 LoRA

LoRA 直接放在下列目录的第一层。不要把 SDXL 和 MOSS 的权重混放。Civitai 链接按版本定位，站点可能要求登录。下载后使用软件的「刷新」与「LoRA 分类」。

| 文件或系列 | 来源 | 位置 |
| --- | --- | --- |
| 明日香、绫波丽 | [Asuka 2506364](https://civitai.com/api/download/models/2506364) · [Rei 2506981](https://civitai.com/api/download/models/2506981) | `illustrious/loras/` |
| hxink、hxlong、hxlong-face、hxshort、hxshort-face | 本地训练系列，未提供公开仓库，见独立离线包 | `illustrious/loras/` |
| Impasto、SpecularSkin | [Impasto 3485744](https://civitai.com/api/download/models/3485744) · [SpecularSkin 3500655](https://civitai.com/api/download/models/3500655) | `moss-loras/` |
| Marie Rose 服装 | [Civitai 3524342](https://civitai.com/models/1821905?modelVersionId=3524342) | `moss-loras/` |
| Marie-Rose-MOSS-SFT-r16-e6 | 独立离线包中提供，未核实同一权重的公开下载页 | `moss-loras/` |

SDXL 使用 [PyTorch](https://github.com/pytorch/pytorch)、[Diffusers](https://github.com/huggingface/diffusers)、[Transformers](https://github.com/huggingface/transformers)、[PEFT](https://github.com/huggingface/peft) 和 [Accelerate](https://github.com/huggingface/accelerate)。也可在全局设置中选择自己的 CUDA Python 环境。显卡驱动由使用者安装，详情见[硬件配置](../README.md#硬件配置)。

第三方模型的使用、修改和再分发受各自许可约束。下载前请查看原作者的说明。离线包由发布者单独提供，链接以发布者公告为准。
