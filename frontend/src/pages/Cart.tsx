import { Link, useNavigate } from 'react-router-dom';
import { ShoppingBag, Trash2, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import ProductImage from '@/components/ui/ProductImage';
import QuantityStepper from '@/components/shop/QuantityStepper';
import AnimatedPage from '@/components/ui/AnimatedPage';
import { inr } from '@/lib/orders';
import { toast } from 'sonner';

const Cart = () => {
  const { items, removeFromCart, updateQuantity, clearCart, totalItems, totalPrice } = useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const handleCheckout = () => {
    if (!isAuthenticated) {
      toast.error('Please log in to complete your order');
      navigate('/login', { state: { from: { pathname: '/checkout' } } });
      return;
    }
    navigate('/checkout');
  };

  if (items.length === 0) {
    return (
      <div className="section-container flex min-h-[60vh] flex-col items-center justify-center text-center">
        <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-muted"><ShoppingBag className="h-9 w-9 text-muted-foreground" /></div>
        <h1 className="mb-2 font-serif text-2xl font-medium">Your cart is empty</h1>
        <p className="mb-6 text-muted-foreground">Add some products to your cart to continue shopping.</p>
        <Button asChild size="lg"><Link to="/products">Browse products</Link></Button>
      </div>
    );
  }

  return (
    <AnimatedPage>
      <div className="section-container">
        <h1 className="page-title">Your Cart</h1>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <div className="surface p-6">
              <div className="mb-2 flex items-center justify-between border-b border-border pb-4">
                <h2 className="text-xl font-medium">Cart items ({totalItems})</h2>
                <button onClick={clearCart} className="text-sm text-muted-foreground transition-colors hover:text-destructive">Clear cart</button>
              </div>

              {items.map(({ product, quantity }) => {
                const soldOut = product.stock !== undefined && product.stock <= 0;
                return (
                  <div key={product.id} className="flex gap-4 border-b border-border py-5 last:border-0">
                    <Link to={`/product/${product.id}`} className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-muted">
                      <ProductImage src={product.image} alt={product.name} className="h-full w-full rounded-none" />
                    </Link>

                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <Link to={`/product/${product.id}`} className="font-medium hover:text-primary">{product.name}</Link>
                        <p className="text-sm text-muted-foreground">
                          {product.category === 'incense' && product.fragrance ? `Fragrance: ${product.fragrance}` : product.weight ? `Weight: ${product.weight}` : ''}
                        </p>
                        <p className="text-sm text-muted-foreground">{inr(product.price)} each</p>
                        {soldOut && <p className="text-sm font-medium text-destructive">Currently sold out</p>}
                      </div>

                      <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                        <QuantityStepper value={quantity} max={product.stock && product.stock > 0 ? Math.min(99, product.stock) : 99} onChange={(q) => updateQuantity(product.id, q)} label={`Quantity of ${product.name}`} />
                        <div className="flex items-center gap-3">
                          <span className="font-semibold tabular-nums">{inr(product.price * quantity)}</span>
                          <button onClick={() => removeFromCart(product.id)} aria-label={`Remove ${product.name}`} className="text-muted-foreground transition-colors hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="surface sticky top-24 p-6">
              <h2 className="mb-4 font-serif text-xl font-medium">Order summary</h2>
              <div className="mb-4 space-y-3 border-b border-border pb-4 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Subtotal ({totalItems} items)</span><span className="tabular-nums">{inr(totalPrice)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Shipping</span><span className="text-green-600 dark:text-green-400">Free</span></div>
              </div>
              <div className="mb-6 flex justify-between text-lg font-semibold"><span>Total</span><span className="tabular-nums text-primary">{inr(totalPrice)}</span></div>
              <Button onClick={handleCheckout} size="lg" className="w-full">Proceed to checkout</Button>
              <Link to="/products" className="mt-5 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="h-4 w-4" /> Continue shopping</Link>
            </div>
          </div>
        </div>
      </div>
    </AnimatedPage>
  );
};

export default Cart;
