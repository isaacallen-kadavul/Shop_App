import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production' || process.env.SEED_DEMO_DATA !== 'true') {
  throw new Error('Demo seed is disabled. Set SEED_DEMO_DATA=true in a non-production environment to load sample catalog data.');
}

const prisma = new PrismaClient();
const categories = [
  ['vegetables', 'Vegetables', 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=600&q=80', '#E8F5E9'],
  ['fruits', 'Fruits', 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?auto=format&fit=crop&w=600&q=80', '#FDE8D8'],
  ['dairy-eggs', 'Dairy & Eggs', 'https://images.unsplash.com/photo-1506617564039-2f3b650b7010?auto=format&fit=crop&w=600&q=80', '#FFF9C4'],
  ['bakery', 'Bakery', 'https://images.unsplash.com/photo-1517433670267-08bbd4be890f?auto=format&fit=crop&w=600&q=80', '#FFE0B2'],
  ['snacks', 'Snacks', 'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?auto=format&fit=crop&w=600&q=80', '#FADBE0'],
  ['beverages', 'Beverages', 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=600&q=80', '#E3F2FD'],
  ['grocery', 'Grocery', 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=600&q=80', '#D7CCC8'],
  ['frozen', 'Frozen', 'https://images.unsplash.com/photo-1584263347416-85a696b4eda7?auto=format&fit=crop&w=600&q=80', '#E0F7FA'],
  ['personal-care', 'Personal Care', 'https://images.unsplash.com/photo-1556228578-8c89e6adf883?auto=format&fit=crop&w=600&q=80', '#F3E5F5'],
  ['household', 'Household', 'https://images.unsplash.com/photo-1583947582886-f40ec95dd752?auto=format&fit=crop&w=600&q=80', '#E0F2F1'],
] as const;

async function main() {
  const categoryIds = new Map<string, string>();
  for (const [index, [slug, name, imageUrl, colorHex]] of categories.entries()) {
    const category = await prisma.category.upsert({ where: { slug }, create: { slug, name, imageUrl, colorHex, sortOrder: index }, update: { name, imageUrl, colorHex, sortOrder: index } });
    categoryIds.set(slug, category.id);
  }
  const samples = [
    { slug: 'alphonso-mangoes', category: 'fruits', name: 'Alphonso Mangoes', imageUrl: 'https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=800&q=80', unitLabel: '1kg', priceMinor: 24900, compareAtMinor: 34900, discountPercent: 29, flashSale: true },
    { slug: 'fresh-strawberries', category: 'fruits', name: 'Fresh Strawberries', imageUrl: 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=800&q=80', unitLabel: '250g', priceMinor: 12900, compareAtMinor: 17900, discountPercent: 28, flashSale: true },
    { slug: 'tomatoes', category: 'vegetables', name: 'Tomatoes', imageUrl: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=800&q=80', unitLabel: '500g', priceMinor: 4000, compareAtMinor: 5600, discountPercent: 29 },
    { slug: 'spinach', category: 'vegetables', name: 'Spinach', imageUrl: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=800&q=80', unitLabel: '1 bunch', priceMinor: 3200, compareAtMinor: 4400, discountPercent: 27 },
    { slug: 'carrots', category: 'vegetables', name: 'Carrots', imageUrl: 'https://images.unsplash.com/photo-1447175008436-054170c2e979?auto=format&fit=crop&w=800&q=80', unitLabel: '500g', priceMinor: 5200, compareAtMinor: 6600, discountPercent: 21 },
  ];
  for (const product of samples) {
    const { category, ...data } = product;
    await prisma.product.upsert({ where: { slug: product.slug }, create: { ...data, categoryId: categoryIds.get(category)!, featured: category === 'vegetables', stockQuantity: 100 }, update: { ...data, categoryId: categoryIds.get(category)!, featured: category === 'vegetables', stockQuantity: 100 } });
  }
  await prisma.banner.upsert({ where: { id: '00000000-0000-4000-8000-000000000001' }, create: { id: '00000000-0000-4000-8000-000000000001', title: 'Breakfast Essentials', subtitle: 'Milk, bread & eggs delivered fast', imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=1200&q=80', ctaLabel: 'Order Now' }, update: {} });
  console.log('Loaded explicitly enabled FreshCart development catalog sample.');
}

main().finally(() => prisma.$disconnect());
