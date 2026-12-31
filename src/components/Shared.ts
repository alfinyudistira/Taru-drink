export interface Shared { box: string[]; setBox: (b: string[]) => void; addId: (id: string) => void; fav: string[]; setFav: (f: string[]) => void; select: (i: number) => void; current: number; setToast: (t: string) => void }
export const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID');
export const total = (n: number) => (n === 3 ? 79000 : n * 28000);
