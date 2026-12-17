// Card previews use smaller assets; detail pages keep the full-size diagrams.
export function cardImage(featuredImage: string): string {
  // The raster assistant thumbnail includes letterboxing around the diagram.
  if (featuredImage === '/projects/site-assistant/featured.webp') return '/projects/site-assistant/featured.svg';
  return featuredImage.replace(/\/featured\.(?:png|webp)$/, "/card.webp");
}
