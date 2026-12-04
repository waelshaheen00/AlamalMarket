/*
# Seed sample products and categories

1. Changes
- Insert a few starter categories and products so the app is usable immediately.
2. Notes
- Idempotent: uses ON CONFLICT DO NOTHING on unique columns.
*/

INSERT INTO categories (name) VALUES
  ('مواد غذائية'),
  ('مشروبات'),
  ('منظفات'),
  ('ألبان وأجبان'),
  ('حلويات وسناكس')
ON CONFLICT (name) DO NOTHING;

INSERT INTO products (barcode, name, category_id, buy_price, sale_price, stock, unit) VALUES
  ('6281000000016', 'لبن جهينة 1 لتر', (SELECT id FROM categories WHERE name='ألبان وأجبان'), 22, 26, 40, 'قطعة'),
  ('6281000000023', 'مياه بركة 1.5 لتر', (SELECT id FROM categories WHERE name='مشروبات'), 4, 6, 120, 'قطعة'),
  ('6281000000030', 'شيبسي كبير', (SELECT id FROM categories WHERE name='حلويات وسناكس'), 9, 12, 80, 'قطعة'),
  ('6281000000047', 'زيت عافية 800 مل', (SELECT id FROM categories WHERE name='مواد غذائية'), 68, 78, 30, 'قطعة'),
  ('6281000000054', 'مسحوق بريل', (SELECT id FROM categories WHERE name='منظفات'), 45, 55, 25, 'قطعة'),
  ('6281000000061', 'سكر 1 كيلو', (SELECT id FROM categories WHERE name='مواد غذائية'), 24, 29, 60, 'كيلو')
ON CONFLICT (barcode) DO NOTHING;