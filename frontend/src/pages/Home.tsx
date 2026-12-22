
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Link, useNavigate } from 'react-router-dom';
import ProductCard, { ProductCardSkeleton } from '@/components/shop/ProductCard';
import { useProducts } from '@/hooks/useProducts';
import AnimatedPage from '@/components/ui/AnimatedPage';
import { AnimatedText } from '@/components/ui/AnimatedComponents';
import { API_ENDPOINTS } from '@/config/api';
import { toast } from 'sonner';
import { Leaf, Truck, ShieldCheck, Sparkles } from 'lucide-react';

const Home = () => {
  const navigate = useNavigate();
  const { products, isLoading } = useProducts();
  const featuredProducts = products.slice(0, 3);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [submittingNewsletter, setSubmittingNewsletter] = useState(false);

  const handleSubmitNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSubscribe();
  };

  const handleSubscribe = async () => {
    const email = newsletterEmail.trim().toLowerCase();
    if (!email) return toast.error('Please enter your email');
    try {
      setSubmittingNewsletter(true);
      const res = await fetch(API_ENDPOINTS.NEWSLETTER.SUBSCRIBE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Subscription failed');
      toast.success('Subscribed! You will receive updates on new products.');
      setNewsletterEmail('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Subscription failed');
    } finally {
      setSubmittingNewsletter(false);
    }
  };

  return (
    <AnimatedPage>
      <div className="min-h-screen">
        <section className="hero-section flex items-center">
          <div className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 md:grid-cols-2 lg:px-8">
            <div>
              <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                <Sparkles className="h-3.5 w-3.5" /> Handmade at our gaushala
              </span>
              <AnimatedText variant="h1" className="mb-5 font-serif text-4xl font-semibold leading-tight tracking-tight text-foreground md:text-6xl">
                Pure &amp; natural, the traditional way
              </AnimatedText>
              <AnimatedText delay={0.1} className="mb-8 max-w-lg text-lg text-muted-foreground">
                Handcrafted incense sticks and authentic A2 cow ghee, made with traditional methods by Savatsya Gau Samvardhan.
              </AnimatedText>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button size="lg" onClick={() => navigate('/products')}>Shop now</Button>
                <Button size="lg" variant="outline" onClick={() => navigate('/about')}>Our story</Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 md:gap-4" aria-hidden>
              {[Leaf, ShieldCheck, Truck, Sparkles].map((Icon, i) => (
                <div key={i} className="surface flex min-h-28 flex-col items-start justify-end gap-2 p-4 md:min-h-36 md:p-5">
                  <Icon className="h-6 w-6 text-primary" />
                  <span className="text-sm font-medium">{['100% natural ingredients', 'Bilona-method A2 ghee', 'Free delivery across India', 'Made with devotion'][i]}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section-container">
          <h2 className="section-title text-center">Our Products</h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="surface p-7 transition-shadow hover:shadow-md">
              <h3 className="mb-2 font-serif text-2xl">Incense Sticks (Dhoop)</h3>
              <p className="mb-5 text-muted-foreground">Handcrafted with natural ingredients, our incense sticks create a serene atmosphere with their delicate fragrances. Made using traditional methods for the purest experience.</p>
              <div className="flex items-center justify-between">
                <span className="font-medium text-primary">₹40 per pack</span>
                <Button asChild variant="outline"><Link to="/products/incense">View products</Link></Button>
              </div>
            </div>
            <div className="surface p-7 transition-shadow hover:shadow-md">
              <h3 className="mb-2 font-serif text-2xl">A2 Cow Ghee</h3>
              <p className="mb-5 text-muted-foreground">Pure, authentic ghee made from A2 cow milk using traditional bilona method for maximum nutrients and flavor. Sourced from our own gau samvardhan (cow protection) center.</p>
              <div className="flex items-center justify-between">
                <span className="font-medium text-primary">₹2,200 per kg</span>
                <Button asChild variant="outline"><Link to="/products/ghee">View products</Link></Button>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-muted/50 py-6">
          <div className="section-container">
            <h2 className="section-title text-center">Featured Products</h2>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featuredProducts.length === 0 && isLoading
                ? Array.from({ length: 3 }).map((_, i) => <ProductCardSkeleton key={i} />)
                : featuredProducts.map((product) => <ProductCard key={product.id} product={product} />)}
            </div>
            <div className="mt-10 text-center">
              <Button asChild size="lg"><Link to="/products">View all products</Link></Button>
            </div>
          </div>
        </section>

        <section className="section-container">
          <div className="grid items-center gap-10 md:grid-cols-2">
            <div>
              <h2 className="section-title">About Savatsya Gau Samvardhan</h2>
              <p className="mb-4 text-muted-foreground">At Savatsya Gau Samvardhan, we believe in preserving traditional methods to create pure and natural products. Our incense sticks and A2 cow ghee are made with carefully selected ingredients to ensure the highest quality.</p>
              <p className="mb-6 text-muted-foreground">Our gau samvardhan (cow protection) initiative ensures that our cows are treated with love and care, following ancient Vedic principles. Every product is crafted with devotion, bringing the goodness of nature to your home.</p>
              <Button asChild><Link to="/about">Read our story</Link></Button>
            </div>
            <div className="flex h-80 items-center justify-center rounded-3xl bg-gradient-to-br from-sawatsya-cream to-sawatsya-sand/60 dark:from-card dark:to-muted">
              <span className="px-6 text-center font-serif text-3xl text-sawatsya-earth dark:text-foreground">Our Sacred Mission</span>
            </div>
          </div>
        </section>

        <section className="bg-muted/50 py-6">
          <div className="section-container">
            <h2 className="section-title text-center">What Our Customers Say</h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                ['"The fragrance of these incense sticks is incredible. So pure and long-lasting. I\'ve been using them for meditation and they create the perfect spiritual atmosphere."', 'Priya S.'],
                ['"This A2 ghee is exceptional! The aroma and taste are simply divine. It reminds me of the ghee my grandmother used to make from our village cows."', 'Rahul M.'],
                ['"I love the dedication to cow protection and natural products. You can really feel the purity and positive energy in everything they create."', 'Anjali P.'],
              ].map(([quote, who]) => (
                <figure key={who} className="surface p-6">
                  <blockquote className="mb-4 italic text-muted-foreground">{quote}</blockquote>
                  <figcaption className="font-medium">— {who}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section className="section-container">
          <div className="surface bg-gradient-to-br from-sawatsya-cream to-card p-8 text-center dark:from-card dark:to-muted md:p-12">
            <h2 className="mb-3 font-serif text-2xl font-medium md:text-3xl">Join our newsletter</h2>
            <p className="mx-auto mb-6 max-w-md text-muted-foreground">Stay updated with our latest products, special offers, and traditional recipes from Savatsya Gau Samvardhan.</p>
            <form onSubmit={handleSubmitNewsletter} className="mx-auto flex max-w-md flex-col gap-3 sm:flex-row">
              <input
                type="email"
                aria-label="Email address"
                placeholder="Your email address"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                className="h-11 flex-1 rounded-lg border border-input bg-background px-4 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <Button type="submit" size="lg" className="whitespace-nowrap" disabled={submittingNewsletter}>
                {submittingNewsletter ? 'Subscribing…' : 'Subscribe'}
              </Button>
            </form>
          </div>
        </section>
      </div>
    </AnimatedPage>
  );
};

export default Home;
