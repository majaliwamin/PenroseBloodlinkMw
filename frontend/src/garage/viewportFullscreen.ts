/** Prefer native fullscreen; an inline expansion is the safe fallback when denied. */
export async function enterViewportFullscreen(
  viewport: Pick<HTMLElement,'requestFullscreen'>,
  doc: Pick<Document,'fullscreenEnabled'|'fullscreenElement'>,
): Promise<'native'|'fallback'> {
  if(typeof viewport.requestFullscreen==='function' && doc.fullscreenEnabled!==false){
    try {
      await viewport.requestFullscreen();
      if(doc.fullscreenElement===viewport)return 'native';
    } catch { /* e.g. embedded browser or platform permission denial */ }
  }
  return 'fallback';
}
