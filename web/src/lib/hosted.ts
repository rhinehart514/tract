// Whether this is Cofork online (docs/hosted.md): the page says so, beside its key. There's no folder of
// theirs to look in, and who has access has a page of its own.
export const HOSTED = document.querySelector('meta[name="tract-hosted"]') !== null;
