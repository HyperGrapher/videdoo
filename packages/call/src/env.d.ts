// Vite turns an import with `?url` into the file's address (the pdf.js worker).
declare module '*?url' {
  const url: string;
  export default url;
}
