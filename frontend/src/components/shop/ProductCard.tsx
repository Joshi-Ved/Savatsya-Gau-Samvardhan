import { Link } from 'react-router-dom';
import { Heart, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import ProductImage from '@/components/ui/ProductImage';
import { Button } from '@/components/ui/button';
import { useCart, Product } from '@/contexts/CartContext';
import { useWishlist } from '@/contexts/WishlistContext';
import { inr } from '@/lib/orders';
import { cn } from '@/lib/utils';

const categoryLabel: Record<string, string> = { incense: 'Incense', ghee: 'A2 Ghee', oil: 'Oil', other: 'Other' };

const ProductCard = ({ product }: { product: Product }) => {
  const { addToCart } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const wished = isInWishlist(product.id);
  const soldOut = product.stock !== undefined && product.stock <= 0;
  const detail = product.category === 'ghee' ? product.weight : product.fragrance;

  return (
    <article className="product-card group relative flex flex-col">
      <button
        type="button"
        onClick={() => {
          toggleWishlist(product);
          toast.success(wished ? `${product.name} removed from wishlist` : `${product.name} added to wishlist`);
        }}
        className="absolute right-3 top-3 z-10 rounded-full bg-background/90 p-2 shadow-sm backdrop-blur transition-transform hover:scale-110"
        aria-label={wished ? 'Remove from wishlist' : 'Add to wishlist'}
        aria-pressed={wished}
      >
        <Heart className={cn('h-4 w-4 transition-colors', wished ? 'fill-red-500 text-red-500' : 'text-muted-foreground')} />
      </button>

      <Link to={`/product/${product.id}`} className="block overflow-hidden">
        <div className="aspect-square overflow-hidden bg-muted">
          <ProductImage src={product.image} alt={product.name} className="h-full w-full rounded-none transition-transform duration-500 group-hover:scale-105" />
        </div>
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <span className="text-[11px] font-medium uppercase tracking-wider text-primary">{categoryLabel[product.category] || product.category}</span>
          <Link to={`/product/${product.id}`}><h3 className="mt-0.5 font-serif text-lg leading-snug text-foreground hover:text-primary">{product.name}</h3></Link>
          {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2">
          <div>
            <span className="text-lg font-semibold text-foreground">{inr(product.price)}</span>
            {soldOut && <span className="ml-2 text-xs font-medium text-destructive">Sold out</span>}
          </div>
          <Button
            size="sm"
            disabled={soldOut}
            onClick={() => { addToCart(product, 1); toast.success(`${product.name} added to cart`); }}
          >
            <ShoppingBag /> Add
          </Button>
        </div>
      </div>
    </article>
  );
};

export const ProductCardSkeleton = () => (
  <div className="product-card" aria-hidden>
    <div className="skeleton aspect-square rounded-none" />
    <div className="space-y-3 p-4"><div className="skeleton h-4 w-1/3" /><div className="skeleton h-5 w-4/5" /><div className="skeleton h-9 w-full" /></div>
  </div>
);

export default ProductCard;
