
import React, { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useProducts } from '@/hooks/useProducts';
import { useCart } from '@/contexts/CartContext';
import ProductImage from '@/components/ui/ProductImage';
import { toast } from 'sonner';
import { ArrowLeft } from 'lucide-react';
import QuantityStepper from '@/components/shop/QuantityStepper';
import { inr } from '@/lib/orders';
import ReviewList from '@/components/reviews/ReviewList';
import ReviewForm from '@/components/reviews/ReviewForm';

const ProductDetail = () => {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { getById, isLive } = useProducts();
  const product = getById(productId);
  const { addToCart } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [reviewsRefreshTrigger, setReviewsRefreshTrigger] = useState(0);

  if (!product && !isLive) {
    return <div className="section-container min-h-[60vh]"><div className="h-8 w-48 rounded bg-muted animate-pulse" /></div>;
  }

  if (!product) {
    return (
      <div className="section-container min-h-[60vh] flex flex-col items-center justify-center">
        <h1 className="text-2xl font-medium mb-4 dark:text-gray-100">Product Not Found</h1>
        <p className="mb-6 dark:text-gray-400">The product you are looking for does not exist or has been removed.</p>
        <Button asChild className="btn-primary">
          <Link to="/products">Back to Products</Link>
        </Button>
      </div>
    );
  }

  const soldOut = product.stock !== undefined && product.stock <= 0;
  const maxQty = product.stock && product.stock > 0 ? Math.min(99, product.stock) : 99;

  const handleAddToCart = () => {
    addToCart(product, quantity);
    toast.success(`${product.name} added to cart!`);
  };

  const handleBuyNow = () => {
    addToCart(product, quantity);
    navigate('/cart');
  };

  return (
    <div className="section-container">
      <div className="mb-6">
        <Link to="/products" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-primary">
          <ArrowLeft className="h-4 w-4" /> Back to products
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-10 md:grid-cols-2">
        <div className="surface self-start overflow-hidden">
          <ProductImage src={product.image} alt={product.name} className="aspect-square h-full w-full rounded-none object-cover" />
        </div>

        <div>
          <h1 className="mb-2 font-serif text-3xl font-medium text-foreground md:text-4xl">{product.name}</h1>
          <div className="mb-4 flex items-center gap-3">
            <span className="text-2xl font-semibold text-primary">{inr(product.price)}</span>
            {soldOut
              ? <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-medium text-destructive">Sold out</span>
              : product.stock !== undefined && product.stock <= 10 && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Only {product.stock} left</span>}
          </div>

          {product.category === 'incense' && product.fragrance && (
            <p className="mb-4 text-muted-foreground"><span className="font-medium text-foreground">Fragrance:</span> {product.fragrance}</p>
          )}
          {product.category === 'ghee' && product.weight && (
            <p className="mb-4 text-muted-foreground"><span className="font-medium text-foreground">Weight:</span> {product.weight}</p>
          )}

          <p className="mb-6 text-muted-foreground">{product.description}</p>

          <div className="mb-6">
            <p className="mb-2 font-medium">Quantity</p>
            <QuantityStepper value={quantity} max={maxQty} onChange={setQuantity} />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button onClick={handleAddToCart} size="lg" className="flex-1" disabled={soldOut}>Add to cart</Button>
            <Button onClick={handleBuyNow} size="lg" variant="outline" className="flex-1" disabled={soldOut}>Buy now</Button>
          </div>

          {/* Additional Info */}
          <div className="mt-8 border-t border-border pt-6">
            <h3 className="font-medium text-gray-700 dark:text-gray-200 mb-2">Additional Information:</h3>
            {product.category === 'incense' && (
              <ul className="text-sm text-gray-600 dark:text-gray-400 space-y-2">
                <li>• Handcrafted using traditional methods</li>
                <li>• Natural ingredients</li>
                <li>• Burning time: approximately 45 minutes per stick</li>
                <li>• 20 sticks per pack</li>
              </ul>
            )}
            {product.category === 'ghee' && (
              <ul className="text-sm text-gray-600 dark:text-gray-400 space-y-2">
                <li>• Made from A2 cow milk</li>
                <li>• Prepared using the traditional bilona method</li>
                <li>• No additives or preservatives</li>
                <li>• Rich in nutrients and beneficial fatty acids</li>
              </ul>
            )}
          </div>

          <div className="mt-12 border-t border-border pt-8">
            <h2 className="text-2xl font-serif font-medium text-sawatsya-wood dark:text-gray-100 mb-6">Reviews & Ratings</h2>
            <div className="grid grid-cols-1 gap-10">
              <ReviewForm
                productId={product.id}
                onReviewSubmitted={() => setReviewsRefreshTrigger(prev => prev + 1)}
              />
              <ReviewList
                productId={product.id}
                refreshTrigger={reviewsRefreshTrigger}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProductDetail;
