import { useQuery } from '@tanstack/react-query';
import { API_ENDPOINTS } from '@/config/api';
import { products as staticProducts } from '@/data/products';
import type { Product } from '@/contexts/CartContext';

type ApiProduct = {
  _id: string;
  slug: string;
  name: string;
  category: Product['category'];
  price: number;
  image: string;
  description: string;
  weight?: string;
  fragrance?: string;
  stock?: number;
  rating?: number;
  numReviews?: number;
};

// The slug is the product's public id: it is what URLs, carts, reviews and orders already use
const toProduct = (p: ApiProduct): Product => ({
  id: p.slug || p._id,
  name: p.name,
  category: p.category,
  price: p.price,
  image: p.image,
  description: p.description,
  weight: p.weight,
  fragrance: p.fragrance,
  stock: p.stock,
  rating: p.rating,
  numReviews: p.numReviews,
});

async function fetchProducts(): Promise<Product[]> {
  const res = await fetch(API_ENDPOINTS.PRODUCTS);
  if (!res.ok) throw new Error('Failed to load products');
  const data: ApiProduct[] = await res.json();
  if (!Array.isArray(data) || data.length === 0) return staticProducts;
  return data.map(toProduct);
}

/**
 * Catalogue from the database, so admin edits (price, stock, new products) reach the storefront.
 * The bundled list is shown instantly while the API wakes up (free hosting cold-starts take a while)
 * and is the fallback if the API is unreachable.
 */
export function useProducts() {
  const query = useQuery({
    queryKey: ['products'],
    queryFn: fetchProducts,
    placeholderData: staticProducts,
    initialDataUpdatedAt: 0,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const products = query.data ?? staticProducts;
  return {
    products,
    /** true once the database answered (or failed), false while only bundled data is shown */
    isLive: !query.isPlaceholderData || query.isError,
    isLoading: query.isPlaceholderData && query.isFetching,
    getById: (id?: string) => (id ? products.find((p) => p.id === id) : undefined),
  };
}
