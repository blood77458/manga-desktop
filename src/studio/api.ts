declare global {
  interface Window {
    studio: Record<string, (...args: any[]) => Promise<any>> & {
      on: (key: string, fn: (arg: any) => void) => () => void
    }
  }
}

export const api = window.studio

export const imageURL = (id: string) => 'art://local/' + id
