/** Sample images shipped in public/samples. All are SYNTHETIC renders, not photographs. */
export interface SampleImage {
  file: string;
  title: string;
  mode: 'cards' | 'sheet' | 'form';
  description: string;
}

export const SAMPLE_IMAGES: SampleImage[] = [
  { file: 'samples/starter-deck.png', title: 'Starter deck — Pizza planner', mode: 'cards', description: '10 loose cards in rows, slightly rotated. Compiles and runs.' },
  { file: 'samples/starter-deck-rearranged.png', title: 'Same deck, rearranged', mode: 'cards', description: 'The two DISPLAY cards were swapped and a PARAMETER changed. Compare with the first scan.' },
  { file: 'samples/starter-deck-bug.png', title: 'Deck with a mistake', mode: 'cards', description: 'One DISPLAY card refers to “pizza” instead of “pizzas”. Shows physical debugging.' },
  { file: 'samples/expense-sheet.png', title: 'Program sheet — Expense processor', mode: 'sheet', description: 'A printed program package page with a manifest and sequenced codes.' },
  { file: 'samples/survey-filled.png', title: 'Filled survey form', mode: 'form', description: 'A PaperForms survey with filled bubbles (for PaperForms).' },
];

export async function fetchSample(file: string): Promise<Blob> {
  const res = await fetch(new URL(file, document.baseURI).href);
  if (!res.ok) throw new Error(`Could not load ${file} (${res.status}).`);
  return res.blob();
}
