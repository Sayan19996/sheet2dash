import type { RawSheet } from './schema';

/** Deterministic demo data so visitors can try the product without a file. */
export function sampleSheet(): RawSheet {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const pick = <T,>(a: T[], w?: number[]) => {
    if (!w) return a[Math.floor(rnd() * a.length)];
    const s = w.reduce((x, y) => x + y, 0);
    let r = rnd() * s;
    for (let i = 0; i < a.length; i++) if ((r -= w[i]) <= 0) return a[i];
    return a[a.length - 1];
  };
  const regions: Record<string, string[]> = {
    North: ['Delhi', 'Punjab', 'Uttar Pradesh', 'Haryana'],
    West: ['Maharashtra', 'Gujarat', 'Rajasthan', 'Goa'],
    South: ['Karnataka', 'Tamil Nadu', 'Kerala', 'Telangana'],
    East: ['West Bengal', 'Odisha', 'Bihar', 'Assam'],
    Central: ['Madhya Pradesh', 'Chhattisgarh'],
  };
  const cats: Record<string, [string, number][]> = {
    Electronics: [['Mobiles', 14000], ['Laptops', 52000], ['Headphones', 2200], ['Smart Watches', 4500]],
    Apparel: [['Shirts', 1200], ['Sarees', 3500], ['Footwear', 2400], ['Jackets', 3200]],
    'Home & Kitchen': [['Cookware', 1800], ['Furniture', 9500], ['Decor', 900], ['Appliances', 7800]],
    Grocery: [['Staples', 450], ['Snacks', 180], ['Beverages', 220]],
    Beauty: [['Skincare', 650], ['Haircare', 420], ['Fragrance', 1500]],
  };
  const reps = ['Aarav Shah', 'Diya Patel', 'Kabir Rao', 'Meera Iyer', 'Rohan Das', 'Sana Khan', 'Vikram Nair', 'Ananya Ghosh'];
  const grid: RawSheet['grid'] = [['Order Date', 'Order ID', 'Region', 'State', 'Category', 'Sub-Category', 'Channel', 'Sales Rep', 'Units', 'Unit Price', 'Revenue', 'Profit']];
  const start = Date.UTC(2024, 3, 1);
  const days = Math.round((Date.UTC(2026, 9, 31) - start) / 86400000);
  for (let i = 0; i < 4200; i++) {
    const d = Math.floor(Math.pow(rnd(), 0.8) * days);
    const date = new Date(start + d * 86400000);
    const month = date.getUTCMonth();
    const festive = month === 9 || month === 10 ? 1.6 : month === 2 ? 1.2 : 1;
    const region = pick(Object.keys(regions), [26, 30, 24, 12, 8]);
    const state = pick(regions[region]);
    const cat = pick(Object.keys(cats), [24, 22, 20, 20, 14]);
    const [sub, price] = pick(cats[cat]);
    const channel = pick(['Online', 'Retail Store', 'Distributor'], [48, 34, 18]);
    const units = Math.max(1, Math.round((1 + rnd() * (price > 5000 ? 3 : 12)) * festive));
    const unitPrice = Math.round(price * (0.85 + rnd() * 0.3));
    const revenue = units * unitPrice * (channel === 'Distributor' ? 0.88 : 1);
    const margin = (cat === 'Electronics' ? 0.08 : cat === 'Beauty' ? 0.32 : cat === 'Apparel' ? 0.26 : 0.18) + (rnd() - 0.5) * 0.12;
    grid.push([date, `SO-${(100000 + i).toString()}`, region, state, cat, sub, channel, pick(reps), units, unitPrice, Math.round(revenue), Math.round(revenue * margin)]);
  }
  return { name: 'Sales', grid };
}
