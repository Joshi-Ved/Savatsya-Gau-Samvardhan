import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useProducts } from '@/hooks/useProducts';
import ProductCard, { ProductCardSkeleton } from '@/components/shop/ProductCard';
import AnimatedPage from '@/components/ui/AnimatedPage';
import { cn } from '@/lib/utils';
import NotFound from '@/pages/NotFound';

const FILTERS = [
  { id: 'all', label: 'All products' },
  { id: 'incense', label: 'Incense sticks' },
  { id: 'ghee', label: 'A2 cow ghee' },
];

const Products = () => {
  const { category } = useParams<{ category?: string }>();
  const { products, isLoading } = useProducts();
  const [active, setActive] = useState<string>(category || 'all');

  useEffect(() => { setActive(category || 'all'); }, [category]);

  // /products/<something-made-up> is a 404, not an empty shop
  if (category && !FILTERS.some((f) => f.id === category)) return <NotFound />;

  const shown = active === 'all' ? products : products.filter((p) => p.category === active);

  return (
    <AnimatedPage>
      <div className="min-h-screen py-6">
        <div className="section-container">
          <h1 className="page-title">Our Products</h1>
          <p className="mx-auto mb-8 max-w-xl text-center text-muted-foreground">Handcrafted incense and bilona-method A2 ghee, made with care at our gaushala.</p>

          <div className="mb-10 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Product categories">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={active === f.id}
                onClick={() => setActive(f.id)}
                className={cn(
                  'rounded-full border px-5 py-2 text-sm font-medium transition-colors',
                  active === f.id ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'border-border bg-card text-foreground hover:bg-muted',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Bundled products show instantly; skeletons only appear if there is truly nothing to show yet */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.length === 0 && isLoading
              ? Array.from({ length: 4 }).map((_, i) => <ProductCardSkeleton key={i} />)
              : shown.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>

          {shown.length === 0 && !isLoading && (
            <p className="mt-12 text-center text-xl text-muted-foreground">No products found in this category.</p>
          )}
        </div>
      </div>
    </AnimatedPage>
  );
};

export default Products;
