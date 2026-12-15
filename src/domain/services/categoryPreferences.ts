import type { Category } from '../entities/Category';

// Persist only supported icon names and opaque RGB colors; no executable or remote content.
export const CATEGORY_ICONS = ['pricetag-outline','home-outline','cart-outline','car-outline','medkit-outline','school-outline','game-controller-outline','repeat-outline','bag-handle-outline','wallet-outline','cash-outline','business-outline','heart-outline','paw-outline','airplane-outline','gift-outline','shield-outline','briefcase-outline','restaurant-outline','phone-portrait-outline','return-up-back-outline','star-outline'] as const;
export type CategoryIcon = typeof CATEGORY_ICONS[number];
export const CATEGORY_COLORS = ['#17628F','#196443','#A36A13','#7354B5','#B13440','#526577','#53C2F1','#61D9A4','#F0C575','#BDACFF','#FF8585','#AEC0D0'] as const;
export type CategoryPreferences = Pick<Category,'color'|'icon'|'favorite'|'sortOrder'>;

export function categoryPreferences(value: Record<string, unknown> | Category): CategoryPreferences {
  const {color,icon,favorite,sortOrder}=value;
  if (color !== undefined && (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color))) throw new Error('Cor da categoria inválida.');
  if (icon !== undefined && !CATEGORY_ICONS.some(i=>i===icon)) throw new Error('Ícone da categoria inválido.');
  if (favorite !== undefined && typeof favorite !== 'boolean') throw new Error('Favorito inválido.');
  if (sortOrder !== undefined && (typeof sortOrder !== 'number' || !Number.isInteger(sortOrder) || sortOrder<0 || sortOrder>9999)) throw new Error('Informe uma ordem inteira de 0 a 9999.');
  return { ...(color!==undefined?{color:color as string}:{}), ...(icon!==undefined?{icon:icon as CategoryIcon}:{}), ...(favorite!==undefined?{favorite:favorite as boolean}:{}), ...(sortOrder!==undefined?{sortOrder:sortOrder as number}:{}) };
}
export const compareCategoryOrder = (a: Pick<Category,'name'|'id'|'sortOrder'>, b: Pick<Category,'name'|'id'|'sortOrder'>) => (a.sortOrder??10000)-(b.sortOrder??10000)||a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id);

/** Counts saved occurrences and purchases, not derived invoice/debt payments or future forecasts. */
export function categoryShortcuts<T extends {id:string;name:string;favorite?:boolean;isActive?:boolean;sortOrder?:number;usageId?:string}>(options: readonly T[], transactions: readonly {categoryId:string;transferId?:string;status?:string;date?:string}[], purchases: readonly {categoryId:string;purchaseDate?:string;consolidatedInvoice?:unknown}[], limit=5, asOf?:string) {
  const available=options.filter(o=>o.isActive!==false);
  const counts=new Map<string,number>();
  for(const item of [...transactions.filter(t=>!t.transferId&&t.status==='paid'&&(!asOf||!t.date||t.date<=asOf)),...purchases.filter(p=>!p.consolidatedInvoice&&(!asOf||!p.purchaseDate||p.purchaseDate<=asOf))]) counts.set(item.categoryId,(counts.get(item.categoryId)??0)+1);
  const favorites=available.filter(o=>o.favorite).sort(compareCategoryOrder);
  const used=available.filter(o=>!o.favorite&&(counts.get(o.usageId??o.id)??0)>0).sort((a,b)=>(counts.get(b.usageId??b.id)??0)-(counts.get(a.usageId??a.id)??0)||compareCategoryOrder(a,b)).slice(0,limit);
  return {favorites,used};
}
