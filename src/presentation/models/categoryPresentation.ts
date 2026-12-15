import type { CategoryIcon } from '../../domain/services/categoryPreferences';
import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import { normalizedCategoryName } from '../../domain/services/categoryCatalog';
import { compareCategoryOrder } from '../../domain/services/categoryPreferences';

type VisualIcon = ComponentProps<typeof Ionicons>['name'];

const defaultIcons: Record<string, CategoryIcon> = {
  'category-food': 'cart-outline', 'category-home': 'home-outline',
  'category-transport': 'car-outline', 'category-health': 'medkit-outline',
  'category-education': 'school-outline', 'category-leisure': 'game-controller-outline',
  'category-subscriptions': 'repeat-outline', 'category-shopping': 'bag-handle-outline',
  'category-banking': 'wallet-outline', 'category-loans': 'cash-outline',
  'category-personal-care': 'heart-outline', 'category-family': 'heart-outline',
  'category-pets': 'paw-outline', 'category-taxes': 'business-outline',
  'category-insurance': 'shield-outline', 'category-travel': 'airplane-outline',
  'category-professional': 'briefcase-outline', 'category-gifts': 'gift-outline',
  'category-salary': 'wallet-outline', 'category-extra-income': 'cash-outline',
  'category-refund': 'return-up-back-outline', 'category-self-employed': 'briefcase-outline',
  'category-retirement': 'wallet-outline', 'category-government-benefits': 'business-outline',
  'category-investment-income': 'cash-outline', 'category-property-income': 'business-outline',
  'category-sales': 'bag-handle-outline', 'category-other-income': 'cash-outline',
};

const subcategoryIcons: Record<string, VisualIcon> = {
  'subcategory-food-market': 'basket-outline',
  'subcategory-food-produce': 'nutrition-outline',
  'subcategory-food-bakery': 'cafe-outline',
  'subcategory-food-butcher': 'restaurant-outline',
  'subcategory-food-restaurants': 'restaurant-outline',
  'subcategory-food-snacks': 'fast-food-outline',
  'subcategory-food-delivery': 'bicycle-outline',
  'subcategory-home-rent': 'key-outline',
  'subcategory-home-condo': 'business-outline',
  'subcategory-home-property-tax': 'receipt-outline',
  'subcategory-home-mortgage': 'document-text-outline',
  'subcategory-home-electricity': 'flash-outline',
  'subcategory-home-water': 'water-outline',
  'subcategory-home-gas': 'flame-outline',
  'subcategory-home-internet': 'wifi-outline',
  'subcategory-home-landline': 'call-outline',
  'subcategory-home-maintenance': 'hammer-outline',
  'subcategory-home-domestic': 'sparkles-outline',
  'subcategory-home-furniture': 'bed-outline',
  'subcategory-transport-fuel': 'speedometer-outline',
  'subcategory-transport-public': 'bus-outline',
  'subcategory-transport-ride': 'car-sport-outline',
  'subcategory-transport-parking': 'location-outline',
  'subcategory-transport-toll': 'trail-sign-outline',
  'subcategory-transport-maintenance': 'build-outline',
  'subcategory-transport-insurance': 'shield-outline',
  'subcategory-transport-ipva': 'receipt-outline',
  'subcategory-transport-licensing': 'document-text-outline',
  'subcategory-transport-fines': 'warning-outline',
  'subcategory-transport-loan': 'cash-outline',
  'subcategory-health-pharmacy': 'medical-outline',
  'subcategory-health-appointments': 'person-outline',
  'subcategory-health-exams': 'flask-outline',
  'subcategory-health-health-plan': 'shield-checkmark-outline',
  'subcategory-health-dental-plan': 'shield-outline',
  'subcategory-health-dentist': 'happy-outline',
  'subcategory-health-psychology': 'chatbubbles-outline',
  'subcategory-health-physiotherapy': 'body-outline',
  'subcategory-health-treatments': 'bandage-outline',
  'subcategory-education-school': 'school-outline',
  'subcategory-education-college': 'library-outline',
  'subcategory-education-courses': 'book-outline',
  'subcategory-education-supplies': 'pencil-outline',
  'subcategory-education-books': 'book-outline',
  'subcategory-education-uniform': 'shirt-outline',
  'subcategory-education-transport': 'bus-outline',
  'subcategory-education-languages': 'language-outline',
  'subcategory-leisure-cinema': 'film-outline',
  'subcategory-leisure-events': 'ticket-outline',
  'subcategory-leisure-games': 'game-controller-outline',
  'subcategory-leisure-outings': 'map-outline',
  'subcategory-leisure-parties': 'balloon-outline',
  'subcategory-leisure-hobbies': 'brush-outline',
  'subcategory-leisure-clubs': 'people-outline',
  'subcategory-subscriptions-video': 'play-circle-outline',
  'subcategory-subscriptions-music': 'musical-notes-outline',
  'subcategory-subscriptions-tv': 'tv-outline',
  'subcategory-subscriptions-mobile': 'phone-portrait-outline',
  'subcategory-subscriptions-software': 'code-slash-outline',
  'subcategory-subscriptions-ai': 'hardware-chip-outline',
  'subcategory-subscriptions-cloud': 'cloud-outline',
  'subcategory-subscriptions-digital': 'document-text-outline',
  'subcategory-shopping-clothes': 'shirt-outline',
  'subcategory-shopping-shoes': 'footsteps-outline',
  'subcategory-shopping-electronics': 'tv-outline',
  'subcategory-shopping-computing': 'laptop-outline',
  'subcategory-shopping-accessories': 'pricetag-outline',
  'subcategory-shopping-housewares': 'restaurant-outline',
  'subcategory-banking-fees': 'receipt-outline',
  'subcategory-banking-packages': 'wallet-outline',
  'subcategory-banking-card-fee': 'card-outline',
  'subcategory-banking-overdraft-interest': 'trending-down-outline',
  'subcategory-banking-card-interest': 'card-outline',
  'subcategory-banking-loan-interest': 'cash-outline',
  'subcategory-banking-iof': 'calculator-outline',
  'subcategory-banking-charges': 'warning-outline',
  'subcategory-loans-personal': 'person-outline',
  'subcategory-loans-payroll': 'briefcase-outline',
  'subcategory-loans-agreements': 'document-text-outline',
  'subcategory-loans-settlement': 'checkmark-circle-outline',
  'subcategory-loans-financing': 'cash-outline',
  'subcategory-personal-care-barber': 'cut-outline',
  'subcategory-personal-care-salon': 'brush-outline',
  'subcategory-personal-care-hygiene': 'water-outline',
  'subcategory-personal-care-cosmetics': 'color-palette-outline',
  'subcategory-personal-care-aesthetics': 'sparkles-outline',
  'subcategory-personal-care-gym': 'barbell-outline',
  'subcategory-personal-care-supplements': 'nutrition-outline',
  'subcategory-family-allowance': 'wallet-outline',
  'subcategory-family-daycare': 'school-outline',
  'subcategory-family-babysitter': 'person-outline',
  'subcategory-family-toys': 'game-controller-outline',
  'subcategory-family-support': 'heart-outline',
  'subcategory-family-aid': 'people-outline',
  'subcategory-family-elderly': 'accessibility-outline',
  'subcategory-pets-food': 'nutrition-outline',
  'subcategory-pets-vet': 'medkit-outline',
  'subcategory-pets-medicine': 'medical-outline',
  'subcategory-pets-vaccines': 'shield-checkmark-outline',
  'subcategory-pets-grooming': 'cut-outline',
  'subcategory-pets-accessories': 'pricetag-outline',
  'subcategory-pets-health-plan': 'shield-outline',
  'subcategory-taxes-income-tax': 'calculator-outline',
  'subcategory-taxes-mei': 'briefcase-outline',
  'subcategory-taxes-fees': 'receipt-outline',
  'subcategory-taxes-documents': 'id-card-outline',
  'subcategory-taxes-notary': 'document-text-outline',
  'subcategory-taxes-accounting': 'calculator-outline',
  'subcategory-insurance-life': 'heart-outline',
  'subcategory-insurance-home': 'home-outline',
  'subcategory-insurance-electronics': 'phone-portrait-outline',
  'subcategory-insurance-travel': 'airplane-outline',
  'subcategory-insurance-risk-pension': 'shield-outline',
  'subcategory-travel-flights': 'airplane-outline',
  'subcategory-travel-lodging': 'bed-outline',
  'subcategory-travel-food': 'restaurant-outline',
  'subcategory-travel-car': 'car-outline',
  'subcategory-travel-tours': 'map-outline',
  'subcategory-travel-luggage': 'briefcase-outline',
  'subcategory-professional-equipment': 'laptop-outline',
  'subcategory-professional-certificates': 'ribbon-outline',
  'subcategory-professional-licenses': 'document-text-outline',
  'subcategory-professional-office': 'business-outline',
  'subcategory-professional-coworking': 'people-outline',
  'subcategory-professional-services': 'briefcase-outline',
  'subcategory-gifts-gifts': 'gift-outline',
  'subcategory-gifts-donations': 'heart-outline',
  'subcategory-gifts-religious': 'heart-outline',
  'subcategory-gifts-campaigns': 'people-outline',
  'subcategory-salary-advance': 'calendar-outline',
  'subcategory-salary-monthly': 'wallet-outline',
  'subcategory-salary-overtime': 'time-outline',
  'subcategory-salary-commissions': 'trending-up-outline',
  'subcategory-salary-gratuities': 'star-outline',
  'subcategory-salary-bonuses': 'gift-outline',
  'subcategory-extra-income-thirteenth': 'calendar-number-outline',
  'subcategory-extra-income-vacation': 'sunny-outline',
  'subcategory-extra-income-plr': 'stats-chart-outline',
  'subcategory-extra-income-prizes': 'trophy-outline',
  'subcategory-extra-income-allowance': 'cash-outline',
  'subcategory-extra-income-occasional': 'wallet-outline',
  'subcategory-extra-income-overtime': 'time-outline',
  'subcategory-extra-income-bonus': 'gift-outline',
  'subcategory-extra-income-commission': 'trending-up-outline',
  'subcategory-refund-business': 'briefcase-outline',
  'subcategory-refund-cashback': 'return-up-back-outline',
  'subcategory-refund-tax': 'calculator-outline',
  'subcategory-refund-expenses': 'receipt-outline',
  'subcategory-self-employed-services': 'construct-outline',
  'subcategory-self-employed-freelance': 'laptop-outline',
  'subcategory-self-employed-consulting': 'chatbubbles-outline',
  'subcategory-self-employed-fees': 'receipt-outline',
  'subcategory-self-employed-commissions': 'trending-up-outline',
  'subcategory-retirement-retirement': 'wallet-outline',
  'subcategory-retirement-death-pension': 'heart-outline',
  'subcategory-retirement-support': 'people-outline',
  'subcategory-retirement-private': 'shield-outline',
  'subcategory-government-benefits-unemployment': 'briefcase-outline',
  'subcategory-government-benefits-assistance': 'heart-outline',
  'subcategory-government-benefits-aid': 'people-outline',
  'subcategory-investment-income-investments': 'trending-up-outline',
  'subcategory-investment-income-dividends': 'pie-chart-outline',
  'subcategory-investment-income-jcp': 'stats-chart-outline',
  'subcategory-investment-income-savings': 'wallet-outline',
  'subcategory-property-income-rent': 'home-outline',
  'subcategory-property-income-lease': 'document-text-outline',
  'subcategory-property-income-other': 'business-outline',
  'subcategory-sales-products': 'bag-handle-outline',
  'subcategory-sales-electronics': 'phone-portrait-outline',
  'subcategory-sales-personal': 'pricetag-outline',
  'subcategory-sales-vehicles': 'car-outline',
  'subcategory-other-income-gifts': 'gift-outline',
  'subcategory-other-income-family': 'people-outline',
  'subcategory-other-income-donations': 'heart-outline',
  'subcategory-other-income-misc': 'cash-outline',
  'subcategory-other-misc': 'pricetag-outline',
  'subcategory-other-unclassified': 'help-circle-outline',
};

type VisualCategory = { id: string; parentId?: string; usageId?: string; icon?: CategoryIcon; color?: string };

/** Display defaults are not persisted and never replace a user's custom icon or color. */
export function categoryVisualIcon(category: VisualCategory, parent?: VisualCategory): VisualIcon {
  // Report filters prefix IDs; use the underlying stable identity, not the display label.
  const id = category.usageId ?? category.id;
  const group = (category.parentId ?? id).replace(/^category:/, '');
  const fallback = Object.prototype.hasOwnProperty.call(defaultIcons, group) ? defaultIcons[group] : undefined;
  const specific = Object.prototype.hasOwnProperty.call(subcategoryIcons, id) ? subcategoryIcons[id] : undefined;
  return category.icon ?? (category.parentId ? parent?.icon : undefined) ?? specific ?? fallback ?? 'pricetag-outline';
}

export function classificationCount(count: number, child = false): string {
  return `${count} ${child ? (count === 1 ? 'subcategoria' : 'subcategorias') : (count === 1 ? 'categoria' : 'categorias')}`;
}

export function classificationSubtitle(category: { isActive: boolean; isDefault: boolean }): string | undefined {
  return !category.isActive ? 'Inativa' : category.isDefault ? undefined : 'Personalizada';
}

/** Filter the already-eligible choices, preserving sentinels, explicit order and parent context. */
export function categoryChoiceRows<T extends {id:string; name:string; parentId?:string; sortOrder?:number}>(options: readonly T[], query: string, group: string | null) {
  const sentinel = (id: string) => id === '' || id === 'all';
  const ordered = [...options].sort((a,b) => Number(sentinel(b.id)) - Number(sentinel(a.id)) || compareCategoryOrder(a,b));
  const byId = new Map(options.map(o => [o.id,o]));
  const normalized = normalizedCategoryName(query);
  const visible = normalized ? ordered.filter(o => normalizedCategoryName(o.name).includes(normalized) || (o.parentId && normalizedCategoryName(byId.get(o.parentId)?.name ?? '').includes(normalized))) : ordered;
  const roots = visible.filter(o => !o.parentId || !byId.has(o.parentId));
  const rows = normalized ? [...roots,...visible.filter(o => o.parentId && byId.has(o.parentId))] : roots.flatMap(root => [root,...(group === root.id ? visible.filter(o => o.parentId === root.id) : [])]);
  return { ordered, byId, normalized, rows };
}

/** An opaque custom color is a decorative fill; use the higher-contrast monochrome glyph. */
export function categoryGlyphColor(color: string): '#FFFFFF' | '#000000' {
  const rgb = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = rgb.reduce((sum, value, index) => sum + value * ([0.2126, 0.7152, 0.0722][index] ?? 0), 0);
  return luminance > Math.sqrt(0.05 * 1.05) - 0.05 ? '#000000' : '#FFFFFF';
}
