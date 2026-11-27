-- ============================================================================
-- LISA NICOLE COMMERCE MANAGEMENT SYSTEM - STAGING SEED MIGRATION
-- Migration: 20261127000002_seed_existing_catalog_and_blog.sql
--
-- WARNING: SYNTHETIC STAGING INVENTORY ONLY
-- The default quantity of 30 units per variant below is strictly staging test data.
-- DO NOT treat 30 units/variant as actual production warehouse inventory.
-- Production stock levels must be reconciled with Lisa Nicole before launch.
-- ============================================================================

-- Mark this database instance explicitly as seeded with synthetic staging inventory
INSERT INTO public.site_settings (setting_key, setting_value)
VALUES (
  'internal_inventory_seed_mode',
  '{"mode": "staging_synthetic_test_data", "default_variant_qty": 30, "production_inventory_approved": false, "requires_owner_reconciliation": true}'::jsonb
)
ON CONFLICT (setting_key) DO UPDATE
SET setting_value = EXCLUDED.setting_value,
    updated_at = now();

-- 1. Insert Categories
INSERT INTO public.categories (id, name, slug, description, sort_order) VALUES
  ('c1000000-0000-0000-0000-000000000001', 'Lip Liners', 'lip-liners', 'Precision definition and contouring lip pencils', 1),
  ('c1000000-0000-0000-0000-000000000002', 'Lipsticks', 'lipsticks', 'Richly pigmented, comfortable luxury lip color', 2),
  ('c1000000-0000-0000-0000-000000000003', 'Lip Glosses', 'lip-glosses', 'High-shine, non-sticky nourishing glosses', 3),
  ('c1000000-0000-0000-0000-000000000004', 'Lip Oils', 'lip-oils', 'Hydrating treatment oils infused with nourishment', 4),
  ('c1000000-0000-0000-0000-000000000005', 'Sets & Bundles', 'sets-bundles', 'Curated luxury collections and gift sets', 5)
ON CONFLICT (slug) DO NOTHING;

-- 2. Insert Products, Images, Variants, and Inventory
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Candy Apple Lip Liner', 'candy-apple-lip-liner', 'Official Candy Apple Lip Liner by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-CANDY-APPLE-LIP-LINER', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000001', 'p1000000-0000-0000-0000-000000000001', 'assets/images/lisa/lip1 (13).jpeg', 'assets/images/lisa/lip1 (13).jpeg', 'Candy Apple Lip Liner', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000001', 'p1000000-0000-0000-0000-000000000001', 'Candy Apple', '#a81c24', 'LN-CANDY-APPLE-LIP-LINER-VAR', 'assets/images/lisa/lip1 (13).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000001', 'v1000000-0000-0000-0000-000000000001', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'Honey Love Lip Liner', 'honey-love-lip-liner', 'Official Honey Love Lip Liner by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-HONEY-LOVE-LIP-LINER', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000002', 'p1000000-0000-0000-0000-000000000002', 'assets/images/lisa/lip1 (8).jpeg', 'assets/images/lisa/lip1 (8).jpeg', 'Honey Love Lip Liner', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000002', 'p1000000-0000-0000-0000-000000000002', 'Honey Love', '#d88f8a', 'LN-HONEY-LOVE-LIP-LINER-VAR', 'assets/images/lisa/lip1 (8).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000002', 'v1000000-0000-0000-0000-000000000002', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'Narcissist Lip Liner', 'narcissist-lip-liner', 'Official Narcissist Lip Liner by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-NARCISSIST-LIP-LINER', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000003', 'p1000000-0000-0000-0000-000000000003', 'assets/images/lisa/lip1 (10).jpeg', 'assets/images/lisa/lip1 (10).jpeg', 'Narcissist Lip Liner', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000003', 'p1000000-0000-0000-0000-000000000003', 'Narcissist', '#6e473b', 'LN-NARCISSIST-LIP-LINER-VAR', 'assets/images/lisa/lip1 (10).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000003', 'v1000000-0000-0000-0000-000000000003', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000001', 'Cupids Bow Lip Liner', 'cupids-bow-lip-liner', 'Official Cupids Bow Lip Liner by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-CUPIDS-BOW-LIP-LINER', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000004', 'p1000000-0000-0000-0000-000000000004', 'assets/images/lisa/lip1 (8).jpeg', 'assets/images/lisa/lip1 (8).jpeg', 'Cupids Bow Lip Liner', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000004', 'p1000000-0000-0000-0000-000000000004', 'Cupids Bow', '#d88f8a', 'LN-CUPIDS-BOW-LIP-LINER-VAR', 'assets/images/lisa/lip1 (8).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000004', 'v1000000-0000-0000-0000-000000000004', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000005', 'c1000000-0000-0000-0000-000000000001', 'Chestnut Lip Liner', 'chestnut-lip-liner', 'Official Chestnut Lip Liner by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-CHESTNUT-LIP-LINER', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000005', 'p1000000-0000-0000-0000-000000000005', 'assets/images/lisa/lip1 (12).jpeg', 'assets/images/lisa/lip1 (12).jpeg', 'Chestnut Lip Liner', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000005', 'p1000000-0000-0000-0000-000000000005', 'Chestnut', '#5c3a21', 'LN-CHESTNUT-LIP-LINER-VAR', 'assets/images/lisa/lip1 (12).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000005', 'v1000000-0000-0000-0000-000000000005', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000006', 'c1000000-0000-0000-0000-000000000003', 'Strawberry Rose Lip Gloss', 'strawberry-rose', 'Official Strawberry Rose Lip Gloss by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-STRAWBERRY-ROSE', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000006', 'p1000000-0000-0000-0000-000000000006', 'assets/images/lisa/lip1 (1).jpeg', 'assets/images/lisa/lip1 (1).jpeg', 'Strawberry Rose Lip Gloss', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000006', 'p1000000-0000-0000-0000-000000000006', 'Strawberry Rose', '#e05a76', 'LN-STRAWBERRY-ROSE-VAR', 'assets/images/lisa/lip1 (1).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000006', 'v1000000-0000-0000-0000-000000000006', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000007', 'c1000000-0000-0000-0000-000000000003', 'Maple Lip Gloss', 'maple', 'Official Maple Lip Gloss by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-MAPLE', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000007', 'p1000000-0000-0000-0000-000000000007', 'assets/images/lisa/lip1 (6).jpeg', 'assets/images/lisa/lip1 (6).jpeg', 'Maple Lip Gloss', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000007', 'p1000000-0000-0000-0000-000000000007', 'Maple', '#94462c', 'LN-MAPLE-VAR', 'assets/images/lisa/lip1 (6).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000007', 'v1000000-0000-0000-0000-000000000007', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000008', 'c1000000-0000-0000-0000-000000000003', 'Caramel Lip Gloss', 'caramel', 'Official Caramel Lip Gloss by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-CARAMEL', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000008', 'p1000000-0000-0000-0000-000000000008', 'assets/images/lisa/lip1 (7).jpeg', 'assets/images/lisa/lip1 (7).jpeg', 'Caramel Lip Gloss', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000008', 'p1000000-0000-0000-0000-000000000008', 'Caramel', '#c7834e', 'LN-CARAMEL-VAR', 'assets/images/lisa/lip1 (7).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000008', 'v1000000-0000-0000-0000-000000000008', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000009', 'c1000000-0000-0000-0000-000000000002', 'Ruby Red Lipstick', 'ruby-red', 'Official Ruby Red Lipstick by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-RUBY-RED', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000009', 'p1000000-0000-0000-0000-000000000009', 'assets/images/lisa/lip1 (3).jpeg', 'assets/images/lisa/lip1 (3).jpeg', 'Ruby Red Lipstick', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000009', 'p1000000-0000-0000-0000-000000000009', 'Ruby Red', '#c91a3c', 'LN-RUBY-RED-VAR', 'assets/images/lisa/lip1 (3).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000009', 'v1000000-0000-0000-0000-000000000009', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000010', 'c1000000-0000-0000-0000-000000000002', 'Sand Lipstick', 'sand', 'Official Sand Lipstick by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-SAND', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000010', 'p1000000-0000-0000-0000-000000000010', 'assets/images/lisa/lip1 (7).jpeg', 'assets/images/lisa/lip1 (7).jpeg', 'Sand Lipstick', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000010', 'p1000000-0000-0000-0000-000000000010', 'Sand', '#d4a373', 'LN-SAND-VAR', 'assets/images/lisa/lip1 (7).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000010', 'v1000000-0000-0000-0000-000000000010', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000011', 'c1000000-0000-0000-0000-000000000002', 'Lilac Lipstick', 'lilac', 'Official Lilac Lipstick by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-LILAC', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000011', 'p1000000-0000-0000-0000-000000000011', 'assets/images/lisa/lip1 (4).jpeg', 'assets/images/lisa/lip1 (4).jpeg', 'Lilac Lipstick', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000011', 'p1000000-0000-0000-0000-000000000011', 'Lilac', '#c8a2c8', 'LN-LILAC-VAR', 'assets/images/lisa/lip1 (4).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000011', 'v1000000-0000-0000-0000-000000000011', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000012', 'c1000000-0000-0000-0000-000000000002', 'Scarlet Lipstick', 'scarlet', 'Official Scarlet Lipstick by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-SCARLET', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000012', 'p1000000-0000-0000-0000-000000000012', 'assets/images/lisa/lip1 (11).jpeg', 'assets/images/lisa/lip1 (11).jpeg', 'Scarlet Lipstick', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000012', 'p1000000-0000-0000-0000-000000000012', 'Scarlet', '#d1001c', 'LN-SCARLET-VAR', 'assets/images/lisa/lip1 (11).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000012', 'v1000000-0000-0000-0000-000000000012', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000013', 'c1000000-0000-0000-0000-000000000002', 'Unbutton Lipstick', 'unbutton', 'Official Unbutton Lipstick by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-UNBUTTON', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000013', 'p1000000-0000-0000-0000-000000000013', 'assets/images/lisa/lip1 (6).jpeg', 'assets/images/lisa/lip1 (6).jpeg', 'Unbutton Lipstick', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000013', 'p1000000-0000-0000-0000-000000000013', 'Unbutton', '#b5654d', 'LN-UNBUTTON-VAR', 'assets/images/lisa/lip1 (6).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000013', 'v1000000-0000-0000-0000-000000000013', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000014', 'c1000000-0000-0000-0000-000000000004', 'Lip Oils Collection', 'lip-oils', 'Official Lip Oils Collection by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-LIP-OILS', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000014', 'p1000000-0000-0000-0000-000000000014', 'assets/images/lisa/lip1 (9).jpeg', 'assets/images/lisa/lip1 (9).jpeg', 'Lip Oils Collection', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000014', 'p1000000-0000-0000-0000-000000000014', 'Lip Oils', '#f5a3b7', 'LN-LIP-OILS-VAR', 'assets/images/lisa/lip1 (9).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000014', 'v1000000-0000-0000-0000-000000000014', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000015', 'c1000000-0000-0000-0000-000000000003', 'Berry Sweet Lip Gloss', 'berry-sweet', 'Official Berry Sweet Lip Gloss by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-BERRY-SWEET', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000015', 'p1000000-0000-0000-0000-000000000015', 'assets/images/lisa/lip1 (2).jpeg', 'assets/images/lisa/lip1 (2).jpeg', 'Berry Sweet Lip Gloss', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000015', 'p1000000-0000-0000-0000-000000000015', 'Berry Sweet', '#b02a5b', 'LN-BERRY-SWEET-VAR', 'assets/images/lisa/lip1 (2).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000015', 'v1000000-0000-0000-0000-000000000015', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000016', 'c1000000-0000-0000-0000-000000000003', 'Roxanne Lip Gloss', 'roxanne', 'Official Roxanne Lip Gloss by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-ROXANNE', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000016', 'p1000000-0000-0000-0000-000000000016', 'assets/images/lisa/lip1 (3).jpeg', 'assets/images/lisa/lip1 (3).jpeg', 'Roxanne Lip Gloss', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000016', 'p1000000-0000-0000-0000-000000000016', 'Roxanne', '#c91a3c', 'LN-ROXANNE-VAR', 'assets/images/lisa/lip1 (3).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000016', 'v1000000-0000-0000-0000-000000000016', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000017', 'c1000000-0000-0000-0000-000000000003', 'Pink Satin Lip Gloss', 'pink-satin', 'Official Pink Satin Lip Gloss by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-PINK-SATIN', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000017', 'p1000000-0000-0000-0000-000000000017', 'assets/images/lisa/lip1 (4).jpeg', 'assets/images/lisa/lip1 (4).jpeg', 'Pink Satin Lip Gloss', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000017', 'p1000000-0000-0000-0000-000000000017', 'Pink Satin', '#f497b6', 'LN-PINK-SATIN-VAR', 'assets/images/lisa/lip1 (4).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000017', 'v1000000-0000-0000-0000-000000000017', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000018', 'c1000000-0000-0000-0000-000000000003', 'Frost Lip Gloss', 'frost', 'Official Frost Lip Gloss by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-FROST', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000018', 'p1000000-0000-0000-0000-000000000018', 'assets/images/lisa/lip1 (5).jpeg', 'assets/images/lisa/lip1 (5).jpeg', 'Frost Lip Gloss', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000018', 'p1000000-0000-0000-0000-000000000018', 'Frost', '#f7e8f0', 'LN-FROST-VAR', 'assets/images/lisa/lip1 (5).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000018', 'v1000000-0000-0000-0000-000000000018', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000019', 'c1000000-0000-0000-0000-000000000002', 'Glosses &amp; Lipsticks &amp; Lip Oil Set', 'glosses-lipsticks-oil-set', 'Official Glosses &amp; Lipsticks &amp; Lip Oil Set by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-GLOSSES-LIPSTICKS-OIL-SET', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000019', 'p1000000-0000-0000-0000-000000000019', 'assets/images/lisa/lip1 (12).jpeg', 'assets/images/lisa/lip1 (12).jpeg', 'Glosses &amp; Lipsticks &amp; Lip Oil Set', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000019', 'p1000000-0000-0000-0000-000000000019', 'Deluxe Bundle Set', '#c91a3c', 'LN-GLOSSES-LIPSTICKS-OIL-SET-VAR', 'assets/images/lisa/lip1 (12).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000019', 'v1000000-0000-0000-0000-000000000019', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000020', 'c1000000-0000-0000-0000-000000000001', 'Ultimate Lip Liners Collection', 'ultimate-lip-liners', 'Official Ultimate Lip Liners Collection by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-ULTIMATE-LIP-LINERS', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000020', 'p1000000-0000-0000-0000-000000000020', 'assets/images/lisa/lip1 (10).jpeg', 'assets/images/lisa/lip1 (10).jpeg', 'Ultimate Lip Liners Collection', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000020', 'p1000000-0000-0000-0000-000000000020', 'Ultimate Liners Set', '#a81c24', 'LN-ULTIMATE-LIP-LINERS-VAR', 'assets/images/lisa/lip1 (10).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000020', 'v1000000-0000-0000-0000-000000000020', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000021', 'c1000000-0000-0000-0000-000000000001', 'Cupids Bow - Lip Liner', 'cupids-bow-lip-liner-2', 'Official Cupids Bow - Lip Liner by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-CUPIDS-BOW-LIP-LINER-2', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000021', 'p1000000-0000-0000-0000-000000000021', 'assets/images/lisa/lip1 (8).jpeg', 'assets/images/lisa/lip1 (8).jpeg', 'Cupids Bow - Lip Liner', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000021', 'p1000000-0000-0000-0000-000000000021', 'Cupids Bow', '#d88f8a', 'LN-CUPIDS-BOW-LIP-LINER-2-VAR', 'assets/images/lisa/lip1 (8).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000021', 'v1000000-0000-0000-0000-000000000021', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000022', 'c1000000-0000-0000-0000-000000000001', 'Ultimate Lip Liner Narcissist', 'ultimate-lip-liner-narcissist', 'Official Ultimate Lip Liner Narcissist by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-ULTIMATE-LIP-LINER-NARCISSIST', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000022', 'p1000000-0000-0000-0000-000000000022', 'assets/images/lisa/lip1 (10).jpeg', 'assets/images/lisa/lip1 (10).jpeg', 'Ultimate Lip Liner Narcissist', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000022', 'p1000000-0000-0000-0000-000000000022', 'Narcissist', '#6e473b', 'LN-ULTIMATE-LIP-LINER-NARCISSIST-VAR', 'assets/images/lisa/lip1 (10).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000022', 'v1000000-0000-0000-0000-000000000022', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000023', 'c1000000-0000-0000-0000-000000000001', 'Ultimate Lip Liner', 'ultimate-lip-liner', 'Official Ultimate Lip Liner by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-ULTIMATE-LIP-LINER', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000023', 'p1000000-0000-0000-0000-000000000023', 'assets/images/lisa/lip1 (13).jpeg', 'assets/images/lisa/lip1 (13).jpeg', 'Ultimate Lip Liner', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000023', 'p1000000-0000-0000-0000-000000000023', 'Ultimate Liner', '#a81c24', 'LN-ULTIMATE-LIP-LINER-VAR', 'assets/images/lisa/lip1 (13).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000023', 'v1000000-0000-0000-0000-000000000023', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;
INSERT INTO public.products (id, category_id, name, slug, description, price_cents, sale_price_cents, sku, status, is_featured)
VALUES ('p1000000-0000-0000-0000-000000000024', 'c1000000-0000-0000-0000-000000000004', 'Glass Slippers - Lip Oils', 'glass-slippers-lip-oils', 'Official Glass Slippers - Lip Oils by Lisa Nicole. Formulated for high-impact beauty and long-wearing comfort.', 1000, 700, 'LN-GLASS-SLIPPERS-LIP-OILS', 'published', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_images (id, product_id, storage_path, public_url, alt_text, position)
VALUES ('m1000000-0000-0000-0000-000000000024', 'p1000000-0000-0000-0000-000000000024', 'assets/images/lisa/lip1 (9).jpeg', 'assets/images/lisa/lip1 (9).jpeg', 'Glass Slippers - Lip Oils', 0)
ON CONFLICT DO NOTHING;

INSERT INTO public.product_variants (id, product_id, shade_name, color_hex, sku, image_url)
VALUES ('v1000000-0000-0000-0000-000000000024', 'p1000000-0000-0000-0000-000000000024', 'Glass Slippers', '#ffffff', 'LN-GLASS-SLIPPERS-LIP-OILS-VAR', 'assets/images/lisa/lip1 (9).jpeg')
ON CONFLICT DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity, reserved_quantity, low_stock_threshold)
VALUES ('i1000000-0000-0000-0000-000000000024', 'v1000000-0000-0000-0000-000000000024', 30, 0, 5)
ON CONFLICT (variant_id) DO NOTHING;

-- 3. Insert Blog Categories
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000001', 'Bridal Glam & Skin Prep', 'bridal-glam-skin-prep') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000002', 'Esthetics & Facials', 'esthetics-facials') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000003', 'Lash Care', 'lash-care') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000004', 'Anti-Aging Skincare', 'anti-aging-skincare') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000005', 'Nail Care & Skin', 'nail-care-skin') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000006', 'Lash Enhancements', 'lash-enhancements') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000007', 'Makeup Artistry', 'makeup-artistry') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000008', 'Nail Care & Spa', 'nail-care-spa') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000009', 'Makeup Consultation', 'makeup-consultation') ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.blog_categories (id, name, slug) VALUES ('b1000000-0000-0000-0000-000000000010', 'Skincare & Esthetics', 'skincare-esthetics') ON CONFLICT (slug) DO NOTHING;

-- 4. Insert Blog Posts
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000001', 'The Art and Science of Lashes: Insights from a Professional Lash Technician', 'the-art-and-science-of-lashes-insights-from-a-professional-lash-technician', 'Lashes can transform a face, enhancing natural beauty and boosting confidence. Behind every flawless set of lashes is a skilled lash technician who combines artistry with precise isolation technique...', '<p>Lashes can transform a face, enhancing natural beauty and boosting confidence. Behind every flawless set of lashes is a skilled lash technician who combines artistry with precise isolation technique...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000006')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000002', 'The Ultimate Guide to Achieving Healthy Nails and Skin in 2026', 'the-ultimate-guide-to-achieving-healthy-nails-and-skin-in-2026', 'Healthy nails and skin are often the first signs of overall wellness. As we move into 2026, new insights and practical approaches make it easier than ever to maintain vibrant skin and strong natural nails...', '<p>Healthy nails and skin are often the first signs of overall wellness. As we move into 2026, new insights and practical approaches make it easier than ever to maintain vibrant skin and strong natural nails...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000002', 'b1000000-0000-0000-0000-000000000005')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000003', 'The Benefits of Hydro Facial for Glowing Skin', 'the-benefits-of-hydro-facial-for-glowing-skin', 'Achieving radiant, healthy skin can feel like a constant challenge. Hydro facial treatments offer a solution that combines gentle exfoliation, deep pore cleansing, and intense hydration in one relaxing session...', '<p>Achieving radiant, healthy skin can feel like a constant challenge. Hydro facial treatments offer a solution that combines gentle exfoliation, deep pore cleansing, and intense hydration in one relaxing session...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000003', 'b1000000-0000-0000-0000-000000000002')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000004', 'The Ultimate Guide to Anti-Aging Secrets for Youthful Skin', 'the-ultimate-guide-to-anti-aging-secrets-for-youthful-skin', 'Aging is a natural process, but maintaining youthful, radiant skin requires targeted esthetician care. Discover collagen-boosting treatments, skin diagnostics, and essential daily homecare habits...', '<p>Aging is a natural process, but maintaining youthful, radiant skin requires targeted esthetician care. Discover collagen-boosting treatments, skin diagnostics, and essential daily homecare habits...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000004', 'b1000000-0000-0000-0000-000000000004')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000005', 'Soft Glam vs. Full Glam: Finding Your Perfect Event Makeup Style', 'soft-glam-vs-full-glam-finding-your-perfect-event-makeup-style', 'Deciding between Soft Glam and Full Glam for your special event? Learn how professional MUA Lisa Nicole Findlay crafts skin-first glam that elevates your natural features without looking heavy...', '<p>Deciding between Soft Glam and Full Glam for your special event? Learn how professional MUA Lisa Nicole Findlay crafts skin-first glam that elevates your natural features without looking heavy...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000005', 'b1000000-0000-0000-0000-000000000007')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000006', 'Essential Skincare Prep Before Your Wedding Makeup Application', 'essential-skincare-prep-before-your-wedding-makeup-application', 'Long-lasting bridal makeup starts months before the big day with proper skin barrier prep. Here is the ultimate esthetician-approved timeline for glowing bridal skin on Long Island...', '<p>Long-lasting bridal makeup starts months before the big day with proper skin barrier prep. Here is the ultimate esthetician-approved timeline for glowing bridal skin on Long Island...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000006', 'b1000000-0000-0000-0000-000000000001')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000007', 'How to Maintain Eyelash Extensions Between Refill Appointments', 'how-to-maintain-eyelash-extensions-between-refill-appointments', 'Proper aftercare prolongs the life of your eyelash extensions and keeps natural lashes healthy. Learn daily cleansing, sleeping posture tips, and oil-free product recommendations...', '<p>Proper aftercare prolongs the life of your eyelash extensions and keeps natural lashes healthy. Learn daily cleansing, sleeping posture tips, and oil-free product recommendations...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000007', 'b1000000-0000-0000-0000-000000000003')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000008', 'The Difference Between Gel Manicures and Natural Nail Restoration', 'the-difference-between-gel-manicures-and-natural-nail-restoration', 'Are gel polish manicures right for your nails, or should you focus on natural nail bed restoration? Explore the benefits of non-damaging cuticle care and nourishing nail oils...', '<p>Are gel polish manicures right for your nails, or should you focus on natural nail bed restoration? Explore the benefits of non-damaging cuticle care and nourishing nail oils...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000008', 'b1000000-0000-0000-0000-000000000008')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000009', '5 Esthetician Secrets for Hydrated Skin During Winter Months', '5-esthetician-secrets-for-hydrated-skin-during-winter-months', 'Cold winds and indoor heating strip moisture from your skin barrier. Discover 5 licensed esthetician tips for maintaining deep hydration and radiant glow all winter long...', '<p>Cold winds and indoor heating strip moisture from your skin barrier. Discover 5 licensed esthetician tips for maintaining deep hydration and radiant glow all winter long...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000009', 'b1000000-0000-0000-0000-000000000010')
ON CONFLICT DO NOTHING;
INSERT INTO public.blog_posts (id, title, slug, excerpt, content, cover_image_url, author_name, status, published_at)
VALUES ('a1000000-0000-0000-0000-000000000010', 'Virtual Makeup Consultation: What to Expect and How to Prepare', 'virtual-makeup-consultation-what-to-expect-and-how-to-prepare', 'Connect with Lisa Nicole from anywhere! Learn how our 1-hour virtual makeup consultation helps evaluate your beauty bag, match products, and refine your daily makeup routine...', '<p>Connect with Lisa Nicole from anywhere! Learn how our 1-hour virtual makeup consultation helps evaluate your beauty bag, match products, and refine your daily makeup routine...</p><p>Read the full comprehensive guide by licensed esthetician Lisa Nicole on maintaining skin health, barrier restoration, and luxury cosmetic artistry.</p>', 'assets/images/08.jpg', 'Lisa Nicole', 'published', now())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.blog_post_categories (blog_post_id, category_id)
VALUES ('a1000000-0000-0000-0000-000000000010', 'b1000000-0000-0000-0000-000000000009')
ON CONFLICT DO NOTHING;
