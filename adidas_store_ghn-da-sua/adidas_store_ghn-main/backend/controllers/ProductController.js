const pool = require('../config/db');
const { isPositive, isStock } = require('../services/validate');

// Trả về thông báo lỗi nếu giá hoặc tồn kho không hợp lệ
function checkProductInput({ original_price, sale_price, variants }) {
  if (!isPositive(original_price) || (sale_price && !isPositive(sale_price))) {
    return 'Giá bán phải lớn hơn 0.';
  }
  if (sale_price && Number(sale_price) >= Number(original_price)) {
    return 'Giá khuyến mãi phải thấp hơn giá niêm yết.';
  }
  let list = variants || [];
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch (e) { return 'Danh sách size không hợp lệ.'; }
  }
  if (!Array.isArray(list) || list.some((v) => !isStock(v.stock_quantity ?? 0))) {
    return 'Tồn kho phải là số nguyên từ 0 trở lên.';
  }
  return null;
}

class ProductController {
  async getListProducts(req, res) {
    try {
      const { search, category, size, maxPrice } = req.query;
      let sql = 'SELECT * FROM products WHERE 1=1';
      const params = [];

      if (search) {
        sql += ' AND name LIKE ?';
        params.push(`%${search}%`);
      }
      if (category && category !== 'ALL') {
        sql += ' AND category = ?';
        params.push(category);
      }
      if (maxPrice) {
        sql += ' AND COALESCE(sale_price, original_price) <= ?';
        params.push(Number(maxPrice));
      }
      sql += ' ORDER BY id DESC';

      const [products] = await pool.query(sql, params);
      const [variants] = await pool.query('SELECT * FROM product_variants WHERE is_active = 1 ORDER BY size_eu ASC');

      let result = products.map((p) => ({
        ...p,
        variants: variants.filter((v) => v.product_id === p.id)
      }));

      if (size && size !== 'ALL') {
        const targetSize = Number(size);
        result = result.filter((p) => p.variants.some((v) => v.size_eu === targetSize && v.stock_quantity > 0));
      }

      res.json(result);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tải danh sách sản phẩm', error: error.message });
    }
  }

  async getProductDetail(req, res) {
    try {
      const { id } = req.params;
      const [products] = await pool.query('SELECT * FROM products WHERE id = ?', [id]);
      if (products.length === 0) return res.status(404).json({ message: 'Không tìm thấy sản phẩm.' });
      const [variants] = await pool.query('SELECT * FROM product_variants WHERE product_id = ? AND is_active = 1 ORDER BY size_eu ASC', [id]);
      res.json({ ...products[0], variants });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tải chi tiết sản phẩm', error: error.message });
    }
  }

  async addProduct(req, res) {
    const conn = await pool.getConnection();
    try {
      const { name, category, description, original_price, sale_price, weight_gram, variants } = req.body || {};

      if (!name || !original_price) {
        return res.status(400).json({ message: 'Vui lòng nhập tên và giá sản phẩm.' });
      }

      const inputError = checkProductInput(req.body);
      if (inputError) return res.status(400).json({ message: inputError });

      await conn.beginTransaction();

      const imageUrl = req.file
        ? `/uploads/${req.file.filename}`
        : 'https://images.unsplash.com/photo-1587563871167-1ee9c731aefb?auto=format&fit=crop&w=800&q=80';

      const [cols] = await conn.query('SHOW COLUMNS FROM products');
      const colNames = cols.map((c) => c.Field);

      const insertFields = ['name', 'category', 'description', 'original_price', 'sale_price', 'image_url'];
      const insertValues = [
        name.trim(),
        category || 'Originals',
        description || '',
        Number(original_price),
        sale_price ? Number(sale_price) : null,
        imageUrl
      ];

      if (colNames.includes('weight_gram')) {
        insertFields.push('weight_gram');
        insertValues.push(Number(weight_gram) || 1200);
      }
      if (colNames.includes('sku')) {
        insertFields.push('sku');
        insertValues.push(`ADS-${Date.now().toString().slice(-6)}`);
      }

      const placeholders = insertFields.map(() => '?').join(', ');
      const [prodResult] = await conn.query(
        `INSERT INTO products (${insertFields.join(', ')}) VALUES (${placeholders})`,
        insertValues
      );

      const productId = prodResult.insertId;
      let parsedVariants = [];
      if (typeof variants === 'string') {
        try { parsedVariants = JSON.parse(variants); } catch (e) {}
      } else if (Array.isArray(variants)) {
        parsedVariants = variants;
      }

      const variantList =
        parsedVariants.length > 0
          ? parsedVariants
          : [
              { size_eu: 39, color: 'Trắng, Đen', stock_quantity: 10 },
              { size_eu: 40, color: 'Trắng, Đen', stock_quantity: 12 },
              { size_eu: 41, color: 'Trắng, Đen', stock_quantity: 8 }
            ];

      const [varCols] = await conn.query('SHOW COLUMNS FROM product_variants');
      const varColNames = varCols.map((c) => c.Field);

      for (const v of variantList) {
        if (varColNames.includes('sku')) {
          await conn.query(
            'INSERT INTO product_variants (product_id, size_eu, color, stock_quantity, sku) VALUES (?, ?, ?, ?, ?)',
            [
              productId,
              Number(v.size_eu),
              v.color || 'Trắng, Đen',
              Number(v.stock_quantity || 0),
              `SKU-${productId}-${v.size_eu}-${Math.floor(Math.random() * 1000)}`
            ]
          );
        } else {
          await conn.query(
            'INSERT INTO product_variants (product_id, size_eu, color, stock_quantity) VALUES (?, ?, ?, ?)',
            [productId, Number(v.size_eu), v.color || 'Trắng, Đen', Number(v.stock_quantity || 0)]
          );
        }
      }

      await conn.commit();
      res.status(201).json({ message: 'Thêm sản phẩm Adidas thành công!', productId });
    } catch (error) {
      await conn.rollback();
      console.error('Lỗi addProduct:', error);
      res.status(500).json({ message: 'Lỗi thêm sản phẩm', error: error.message });
    } finally {
      conn.release();
    }
  }

  async updateProduct(req, res) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const { id } = req.params;
      const { name, category, description, original_price, sale_price, weight_gram, variants } = req.body || {};

      const inputError = checkProductInput(req.body || {});
      if (inputError) {
        await conn.rollback();
        return res.status(400).json({ message: inputError });
      }

      const [cols] = await conn.query('SHOW COLUMNS FROM products');
      const colNames = cols.map((c) => c.Field);

      const updateFields = ['name = ?', 'category = ?', 'description = ?', 'original_price = ?', 'sale_price = ?'];
      const updateValues = [
        name,
        category,
        description || '',
        Number(original_price),
        sale_price ? Number(sale_price) : null
      ];

      if (colNames.includes('weight_gram')) {
        updateFields.push('weight_gram = ?');
        updateValues.push(Number(weight_gram) || 1200);
      }
      if (req.file) {
        updateFields.push('image_url = ?');
        updateValues.push(`/uploads/${req.file.filename}`);
      }

      updateValues.push(id);
      await conn.query(`UPDATE products SET ${updateFields.join(', ')} WHERE id = ?`, updateValues);

      let parsedVariants = [];
      if (typeof variants === 'string') {
        try { parsedVariants = JSON.parse(variants); } catch (e) {}
      } else if (Array.isArray(variants)) {
        parsedVariants = variants;
      }

      const [varCols] = await conn.query('SHOW COLUMNS FROM product_variants');
      const varColNames = varCols.map((c) => c.Field);

      // Dòng size bị xóa trên form thì ngừng bán (giữ bản ghi vì đơn cũ còn tham chiếu)
      if (variants !== undefined) {
        const keep = parsedVariants.filter((v) => v.id).map((v) => Number(v.id));
        await conn.query(
          `UPDATE product_variants SET is_active = 0 WHERE product_id = ?${keep.length ? ' AND id NOT IN (?)' : ''}`,
          keep.length ? [id, keep] : [id]
        );
      }

      for (const v of parsedVariants) {
        if (v.id) {
          const [rows] = await conn.query(
            'SELECT stock_quantity, size_eu FROM product_variants WHERE id = ? AND product_id = ? FOR UPDATE',
            [v.id, id]
          );
          if (!rows.length) continue;
          // Chỉ ghi tồn kho khi admin thật sự sửa, và tồn chưa bị đơn hàng khác làm thay đổi
          let stock = Number(v.stock_quantity);
          if (v.original_stock !== undefined && v.original_stock !== null) {
            if (stock === Number(v.original_stock)) {
              stock = rows[0].stock_quantity;
            } else if (rows[0].stock_quantity !== Number(v.original_stock)) {
              await conn.rollback();
              return res.status(409).json({
                message: `Tồn kho size ${rows[0].size_eu} vừa thay đổi (còn ${rows[0].stock_quantity} đôi). Hãy mở lại form rồi lưu.`
              });
            }
          }
          await conn.query(
            'UPDATE product_variants SET size_eu = ?, color = ?, stock_quantity = ? WHERE id = ?',
            [Number(v.size_eu), v.color, stock, v.id]
          );
        } else if (varColNames.includes('sku')) {
          await conn.query(
            'INSERT INTO product_variants (product_id, size_eu, color, stock_quantity, sku) VALUES (?, ?, ?, ?, ?)',
            [id, Number(v.size_eu), v.color || 'Trắng, Đen', Number(v.stock_quantity || 0), `SKU-${id}-${v.size_eu}-${Math.floor(Math.random() * 1000)}`]
          );
        } else {
          await conn.query(
            'INSERT INTO product_variants (product_id, size_eu, color, stock_quantity) VALUES (?, ?, ?, ?)',
            [id, Number(v.size_eu), v.color || 'Trắng, Đen', Number(v.stock_quantity || 0)]
          );
        }
      }

      await conn.commit();
      res.json({ message: 'Cập nhật sản phẩm & kho size thành công!' });
    } catch (error) {
      await conn.rollback();
      console.error('Lỗi updateProduct:', error);
      res.status(500).json({ message: 'Lỗi cập nhật sản phẩm', error: error.message });
    } finally {
      conn.release();
    }
  }

  async updateVariantStock(req, res) {
    try {
      const { variantId } = req.params;
      const { stock_quantity } = req.body;
      if (!isStock(stock_quantity)) {
        return res.status(400).json({ message: 'Tồn kho phải là số nguyên từ 0 trở lên.' });
      }
      await pool.query('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [Number(stock_quantity), variantId]);
      res.json({ message: 'Cập nhật tồn kho thành công!' });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi cập nhật tồn kho', error: error.message });
    }
  }

  async deleteProduct(req, res) {
    try {
      const { id } = req.params;
      await pool.query('DELETE FROM products WHERE id = ?', [id]);
      res.json({ message: 'Đã xóa sản phẩm!' });
    } catch (error) {
      res.status(409).json({ message: 'Không thể xóa sản phẩm đã phát sinh đơn hàng.', error: error.message });
    }
  }

  async getSlides(req, res) {
    try {
      const [rows] = await pool.query('SELECT * FROM slides WHERE is_active = 1 ORDER BY id DESC');
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tải slider', error: error.message });
    }
  }

  async addSlide(req, res) {
    try {
      const { title, subtitle } = req.body || {};
      const imageUrl = req.file
        ? `/uploads/${req.file.filename}`
        : 'https://images.unsplash.com/photo-1556906781-9a412961c28c?auto=format&fit=crop&w=1600&q=80';
      await pool.query('INSERT INTO slides (title, subtitle, image_url) VALUES (?, ?, ?)', [title, subtitle, imageUrl]);
      res.status(201).json({ message: 'Thêm slide thành công!' });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi thêm slide', error: error.message });
    }
  }

  async deleteSlide(req, res) {
    try {
      await pool.query('DELETE FROM slides WHERE id = ?', [req.params.id]);
      res.json({ message: 'Đã xóa slide!' });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi xóa slide', error: error.message });
    }
  }
}

module.exports = new ProductController();