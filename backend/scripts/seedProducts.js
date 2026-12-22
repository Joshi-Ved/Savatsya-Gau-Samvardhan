import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Product from '../models/Product.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Data from frontend/src/data/products.ts
const products = [
    {
        slug: 'incense-1',
        name: 'Sandalwood Incense Sticks',
        category: 'incense',
        price: 40,
        image: '/images/products/incense/sandalwood-incense.jpg',
        description: 'Our premium sandalwood incense sticks are handcrafted using traditional methods. Each stick burns for approximately 45 minutes, filling your space with the calming, woody aroma of pure sandalwood.',
        fragrance: 'Sandalwood',
        stock: 100
    },
    {
        slug: 'incense-2',
        name: 'Rose Incense Sticks',
        category: 'incense',
        price: 40,
        image: '/images/products/incense/rose-incense.jpg',
        description: 'Handcrafted rose incense sticks made with real rose petals and essential oils. Creates a romantic and soothing atmosphere, perfect for meditation and relaxation.',
        fragrance: 'Rose',
        stock: 100
    },
    {
        slug: 'incense-3',
        name: 'Lavender Incense Sticks',
        category: 'incense',
        price: 40,
        image: '/images/products/incense/lavender-incense.jpg',
        description: 'Our lavender incense sticks are made with pure lavender essential oil. Known for its calming properties, these sticks help create a peaceful environment for relaxation and stress relief.',
        fragrance: 'Lavender',
        stock: 100
    },
    {
        slug: 'incense-4',
        name: 'Jasmine Incense Sticks',
        category: 'incense',
        price: 40,
        image: '/images/products/incense/jasmine-incense.jpg',
        description: 'Fragrant jasmine incense sticks handmade with real jasmine flowers. These sticks emit a sweet, exotic aroma that uplifts mood and creates a serene atmosphere.',
        fragrance: 'Jasmine',
        stock: 100
    },
    {
        slug: 'ghee-1',
        name: 'A2 Cow Ghee - 500g',
        category: 'ghee',
        price: 1100,
        image: '/images/products/ghee/ghee-500g.jpg',
        description: 'Pure A2 cow ghee made from the milk of indigenous cows using the traditional bilona method. Rich in nutrients and with a golden hue and nutty aroma. Perfect for cooking, religious rituals, and Ayurvedic remedies.',
        weight: '500g',
        stock: 50
    },
    {
        slug: 'ghee-2',
        name: 'A2 Cow Ghee - 1kg',
        category: 'ghee',
        price: 2200,
        image: '/images/products/ghee/ghee-1kg.png',
        description: 'Pure A2 cow ghee made from the milk of indigenous cows using the traditional bilona method. Rich in nutrients and with a golden hue and nutty aroma. Perfect for cooking, religious rituals, and Ayurvedic remedies.',
        weight: '1kg',
        stock: 50
    }
];

/**
 * Older seeds stored image paths with extensions that do not exist (.jpeg), so those products showed
 * placeholders. Repoint them without touching anything else the admin has edited.
 */
export const fixLegacyImagePaths = async () => {
    for (const p of products) {
        const stem = p.image.replace(/\.[a-z]+$/, '');
        await Product.updateOne({ slug: p.slug, image: `${stem}.jpeg` }, { $set: { image: p.image } });
    }
};

export const seedProductsData = async (shouldExit = true) => {
    try {
        // Upsert products based on slug
        for (const product of products) {
            await Product.findOneAndUpdate(
                { slug: product.slug },
                product,
                { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
            );
            console.log(`Synced product: ${product.name}`);
        }

        console.log('Product seeding completed.');
        if (shouldExit) process.exit(0);
    } catch (error) {
        console.error('Error seeding products:', error);
        if (shouldExit) process.exit(1);
        throw error;
    }
};

const runIfDirect = async () => {
    const isDirect = process.argv[1] && (
        process.argv[1].endsWith('seedProducts.js') || 
        process.argv[1].endsWith('seedProducts')
    );
    if (isDirect) {
        if (!process.env.MONGO_URI) {
            console.error('MONGO_URI is not defined in .env');
            process.exit(1);
        }
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to MongoDB');
        await seedProductsData(true);
    }
};

runIfDirect();
