import type { APIRoute } from 'astro';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];

// Read only the text of the two paragraphs. Never serve the provider's SVG or scripts.
function plainText(node: Node): string {
  if ('value' in node) return node.value;
  return 'childNodes' in node ? node.childNodes.map(plainText).join('') : '';
}

function paragraph(node: Node, name: string): string {
  if ('tagName' in node && node.tagName === 'p' &&
      node.attrs.some(attr => attr.name === 'class' && attr.value === name)) {
    return plainText(node).replace(/^[QA]\.\s*/, '').trim();
  }
  if ('childNodes' in node) {
    for (const child of node.childNodes) {
      const result = paragraph(child, name);
      if (result) return result;
    }
  }
  return '';
}

export const GET: APIRoute = async () => {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const response = await fetch('https://readme-jokes.vercel.app/api?theme=radical&t=' + Date.now(), {
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error();
    const card = parseFragment(await response.text());
    const question = paragraph(card, 'question');
    const answer = paragraph(card, 'answer');
    if (question && answer) return Response.json({ question, answer }, { headers });
  } catch {
    // Keep a complete joke available during outages.
  }
  return Response.json({
    question: 'Why did the developer bring a ladder to the code review?',
    answer: 'The team asked for a higher level of abstraction.',
  }, { headers });
};
