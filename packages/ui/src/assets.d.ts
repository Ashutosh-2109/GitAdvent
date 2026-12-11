/** Vite turns imported .svg files into URLs. */
declare module "*.svg" {
  const url: string;
  export default url;
}
