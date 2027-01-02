import { BRAND } from '../config';

export type VariantId = 'kala' | 'rimba' | 'bara';

export type VariantCategory =
  | 'botanical-coffee'
  | 'citrus-herbal'
  | 'spiced-root';

export type TasteScore = [string, number];

export interface Variant {
  id: VariantId;
  name: string;
  blend: string;
  note: string;
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  accentFg: string;
  metal: string;
  label: string;
  scores: TasteScore[];
  imageUrl?: string;
  glow: string;
  shadow: string;
  rim: string;
  ritual: string;
  parts: string[];
  bits: [string, string][];

  // Katalog & inventory (siap pakai, opsional agar kompatibel mundur)
  sku?: string;
  category?: VariantCategory;
  stock?: number;
  lowStockThreshold?: number;
  available?: boolean;
  tags?: string[];
}

const s = (
  manis: number,
  asam: number,
  rempah: number,
  soda: number,
): TasteScore[] => [
  ['Manis', manis],
  ['Asam', asam],
  ['Rempah', rempah],
  ['Soda', soda],
];

export const PRICE = {
  can: BRAND.priceCan,
  box: BRAND.priceBox,
};

export const variants: Variant[] = [
  {
    id: 'kala',
    sku: 'TR-KAL-330',
    category: 'botanical-coffee',
    stock: 48,
    lowStockThreshold: 12,
    available: true,
    tags: ['Kopi', 'Karamel', 'Cold Brew', '0% Alkohol'],
    name: 'KALA',
    blend: 'Kopi ceri & gula aren',
    note: 'Diseduh dingin hingga 18 jam. Gelap, bulat, berakhir karamel.',
    bg: '#5A2E17',
    ink: '#FFF3E4',
    muted: '#EBCDB0',
    accent: '#FFD9A8',
    accentFg: '#3A1C0C',
    metal: '#C9A488',
    label: '#F3E9DC',
    glow: '#C98A5266',
    shadow: 'rgb(74 40 20/.34)',
    rim: '#E7B38A',
    ritual: 'Gelas rock, satu es batu besar, kulit jeruk tipis.',
    parts: ['kopi ceri', 'gula aren', 'biji kopi sangrai', 'air soda'],
    bits: [
      ['Ceri kopi', 'Manis buah, sedikit anggur'],
      ['Biji sangrai', 'Pahit bersih, aroma cokelat'],
      ['Gula aren', 'Karamel dan asap tipis'],
      ['Sangrai gelap', 'Badan yang bulat'],
    ],
    scores: s(58, 32, 78, 62),
  },
  {
    id: 'rimba',
    sku: 'TR-RMB-330',
    category: 'citrus-herbal',
    stock: 36,
    lowStockThreshold: 12,
    available: true,
    tags: ['Segar', 'Sitrus', 'Herbal', '0% Alkohol'],
    name: 'RIMBA',
    blend: 'Serai, pandan & jeruk nipis',
    note: 'Hijau dan terang, dengan gelembung halus yang renyah.',
    bg: '#1D5C33',
    ink: '#F4FCEB',
    muted: '#CFE6C4',
    accent: '#D9F26B',
    accentFg: '#14331F',
    metal: '#AEBDAF',
    label: '#173826',
    glow: '#8DCB4E66',
    shadow: 'rgb(24 62 40/.30)',
    rim: '#C4DDAA',
    ritual: 'Gelas tinggi, es penuh, sebatang serai.',
    parts: ['serai', 'pandan', 'jeruk nipis', 'air soda'],
    bits: [
      ['Daun pandan', 'Wangi lembut seperti nasi hangat'],
      ['Jeruk nipis', 'Asam tajam dan segar'],
      ['Soda halus', 'Gelembung kecil, renyah'],
      ['Serai', 'Sitrus hijau di ujung'],
    ],
    scores: s(36, 74, 28, 88),
  },
  {
    id: 'bara',
    sku: 'TR-BRA-330',
    category: 'spiced-root',
    stock: 14,
    lowStockThreshold: 12,
    available: true,
    tags: ['Rempah', 'Hangat', 'Pedas Halus', '0% Alkohol'],
    name: 'BARA',
    blend: 'Jahe merah, asam jawa & kayu manis',
    note: 'Hangat di tenggorokan, segar di ujung lidah.',
    bg: '#B3311A',
    ink: '#FFF4EA',
    muted: '#FFDCC9',
    accent: '#FFE2B8',
    accentFg: '#5A1520',
    metal: '#D9B3A0',
    label: '#5A1520',
    glow: '#F0803C66',
    shadow: 'rgb(92 24 24/.30)',
    rim: '#F0A88C',
    ritual: 'Gelas pendek, es serut, kayu manis pengaduk.',
    parts: ['jahe merah', 'asam jawa', 'kayu manis', 'bunga lawang'],
    bits: [
      ['Jahe merah', 'Hangat yang menjalar'],
      ['Kayu manis', 'Manis kayu, tanpa gula'],
      ['Bunga lawang', 'Jejak adas yang samar'],
      ['Asam jawa', 'Asam bulat, sedikit karamel'],
    ],
    scores: s(44, 66, 82, 70),
  },
];

/* ---------- Helper katalog ---------- */

export const getVariantById = (id: string): Variant | undefined =>
  variants.find((v) => v.id === id);

export const isOutOfStock = (v: Variant): boolean =>
  v.available === false || (typeof v.stock === 'number' && v.stock <= 0);

export const isAvailable = (v: Variant): boolean => !isOutOfStock(v);

export const isLowStock = (v: Variant): boolean =>
  typeof v.stock === 'number' &&
  typeof v.lowStockThreshold === 'number' &&
  v.stock > 0 &&
  v.stock <= v.lowStockThreshold;

const idr = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export const formatIDR = (value: number): string => idr.format(value);
