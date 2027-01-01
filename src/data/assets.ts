// Taruh foto/render di src/assets dengan nama yang sama; otomatis dipakai saat build.
const files = import.meta.glob('../assets/*.{webp,png}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const asset = (name: string): string | undefined => files[`../assets/${name}.webp`] ?? files[`../assets/${name}.png`];
export const canSrc = (id: string, back = false) => asset(`${id}-can${back ? '-back' : ''}`) ?? asset(`${id}-can`);
export const BIT_FILES: Record<string, string[]> = { kala: ['kala-ceri', 'kala-kopi'], rimba: ['rimba-pandan', 'rimba-jeruk'], bara: ['bara-jahe', 'bara-kayumanis'] };
// cadangan sementara: hasil creative-claw di CDN, dipakai selama file lokal belum ada
const CDN = 'https://cdn.creativeclaw.co/u/5d4a6cea/images/';
export const REMOTE: Record<string, string> = Object.fromEntries(Object.entries({
  'kala-ceri': 'e4b07610-92c5-40bb-bf00-beded915bed5', 'kala-kopi': '185a221e-0722-4e51-b6f3-ad15a98c0448',
  'rimba-pandan': '9ace67c8-c6fc-46d1-b0f2-0740708981f4', 'rimba-jeruk': '133072ab-0a88-4c4b-a4a5-c55ee0804663',
  'bara-jahe': '21856364-3d53-4e43-b281-16a20d1378ee', 'bara-kayumanis': '52cfae18-0d49-4931-9a87-6cf76726f23f',
}).map(([k, id]) => [k, `${CDN}${id}.webp`]));
