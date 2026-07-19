declare module "pagedjs" {
  export class Previewer {
    preview(
      content: string,
      styles: Array<Record<string, string>> | string[],
      renderTo: HTMLElement,
    ): Promise<unknown>;
  }
}
