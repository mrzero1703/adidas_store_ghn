async function loadSlides() {
  try {
    const res = await fetch('/api/slides');
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      slides = data;
      renderSlide();
    }
  } catch (e) {
    console.error('Lỗi tải slides:', e);
  }
}

function renderSlide() {
  if (!slides.length) return;
  const idx = currentSlideIndex % slides.length;
  const s = slides[idx];
  document.getElementById('slide-img').src = s.image_url;
  document.getElementById('slide-title').textContent = s.title;
  document.getElementById('slide-subtitle').textContent = s.subtitle || '';

  document.getElementById('slide-dots').innerHTML = slides
    .map(
      (_, i) =>
        `<button onclick="goSlide(${i})" class="h-2 rounded-full transition-all ${
          i === idx ? 'w-6 bg-white' : 'w-2 bg-white/40'
        }"></button>`
    )
    .join('');
}

function goSlide(i) { currentSlideIndex = i; renderSlide(); }
function nextSlide() { if (slides.length) { currentSlideIndex = (currentSlideIndex + 1) % slides.length; renderSlide(); } }
function prevSlide() { if (slides.length) { currentSlideIndex = (currentSlideIndex - 1 + slides.length) % slides.length; renderSlide(); } }

// ================= SẢN PHẨM & BỘ LỌC (FR-01, FR-02, BR-03) =================
function resetFilters() {
  document.getElementById('filter-search').value = '';
  document.getElementById('filter-category').value = 'ALL';
  document.getElementById('filter-size').value = 'ALL';
  document.getElementById('filter-price').value = '';
  document.getElementById('filter-sort').value = 'default';
  loadProducts();
}

async function loadProducts() {
  const grid = document.getElementById('product-grid');
  try {
    const search = document.getElementById('filter-search').value;
    const category = document.getElementById('filter-category').value;
    const size = document.getElementById('filter-size').value;
    const maxPrice = document.getElementById('filter-price').value;

    const params = new URLSearchParams({ search, category, size, maxPrice });
    const res = await fetch(`/api/products?${params.toString()}`);
    const data = await res.json();

    if (!res.ok || !Array.isArray(data)) {
      grid.innerHTML = `<div class="col-span-full bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm">
        Không thể tải danh sách sản phẩm từ MySQL: ${data.message || data.error || 'Lỗi API'}
      </div>`;
      return;
    }

    products = data;
    renderProducts();
  } catch (err) {
    grid.innerHTML = `<div class="col-span-full bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm">
      Lỗi kết nối máy chủ: ${err.message}
    </div>`;
  }
}

function renderProducts() {
  const grid = document.getElementById('product-grid');
  const sortMode = document.getElementById('filter-sort').value;

  let list = [...products];
  if (sortMode === 'price_asc') {
    list.sort((a, b) => Number(a.sale_price || a.original_price) - Number(b.sale_price || b.original_price));
  } else if (sortMode === 'price_desc') {
    list.sort((a, b) => Number(b.sale_price || b.original_price) - Number(a.sale_price || a.original_price));
  } else if (sortMode === 'sale') {
    list = list.filter((p) => Boolean(p.sale_price));
  }

  document.getElementById('product-total-badge').textContent = `${list.length} mẫu`;

  if (!list.length) {
    grid.innerHTML = `<div class="col-span-full bg-white border border-slate-200 rounded-3xl text-center py-12 text-slate-500 text-sm">
      Không tìm thấy mẫu giày Adidas phù hợp bộ lọc hiện tại.
    </div>`;
    return;
  }

  grid.innerHTML = list
    .map((p) => {
      const variants = p.variants || [];
      const defaultVar = variants.find((v) => v.stock_quantity > 0) || variants[0];
      if (!selectedVariants[p.id] && defaultVar) {
        selectedVariants[p.id] = defaultVar.id;
      }
      const activeVar = variants.find((v) => v.id === selectedVariants[p.id]) || defaultVar;
      const activePrice = Number(p.sale_price || p.original_price);
      const origPrice = Number(p.original_price);
      const discountPct = p.sale_price ? Math.round(((origPrice - activePrice) / origPrice) * 100) : 0;
      const outOfStockAll = variants.every((v) => v.stock_quantity <= 0);

      const sizeButtons = variants
        .map((v) => {
          const isSelected = activeVar && v.id === activeVar.id;
          return `<button type="button"
            onclick="selectVariant(${p.id}, ${v.id})"
            ${v.stock_quantity <= 0 ? 'disabled' : ''}
            class="size-pill border border-slate-300 rounded-lg px-2.5 py-1 text-xs ${isSelected ? 'active' : 'hover:border-black'}">
            ${v.size_eu} <span class="text-[10px] opacity-75">(${v.stock_quantity})</span>
          </button>`;
        })
        .join('');

      return `
      <div class="group bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col justify-between">
        <div>
          <div class="relative h-60 bg-slate-100 overflow-hidden cursor-pointer" onclick="openProductModal(${p.id})">
            <img src="${p.image_url}" alt="${p.name}" class="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
            <span class="absolute top-3 left-3 bg-black text-white text-[11px] font-bold px-3 py-1 rounded-full">${p.category}</span>
            ${discountPct > 0 ? `<span class="absolute top-3 right-3 bg-orange-600 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-full">-${discountPct}%</span>` : ''}
          </div>
          <div class="p-5 space-y-2.5">
            <h3 onclick="openProductModal(${p.id})" class="font-extrabold text-base text-slate-900 hover:text-orange-600 cursor-pointer">${p.name}</h3>
            <p class="text-xs text-slate-500 line-clamp-2">${p.description || ''}</p>
            <div class="flex items-baseline gap-2">
              <span class="text-lg font-black text-slate-900">${formatVND(activePrice)}</span>
              ${p.sale_price ? `<span class="text-xs text-slate-400 line-through">${formatVND(origPrice)}</span>` : ''}
            </div>
            <div>
              <div class="text-[11px] font-semibold text-slate-600 mb-1.5">
                Size EU (${activeVar ? `${activeVar.color} • Còn ${activeVar.stock_quantity} đôi` : 'Hết hàng'}):
              </div>
              <div class="flex flex-wrap gap-1.5">${sizeButtons}</div>
            </div>
          </div>
        </div>
        <div class="p-5 pt-0">
          <div class="grid grid-cols-2 gap-2">
            <button onclick="addToCart(${p.id})" ${outOfStockAll ? 'disabled' : ''}
              class="py-3 rounded-full font-extrabold text-[11px] tracking-wide whitespace-nowrap ${
                outOfStockAll ? 'bg-slate-200 text-slate-500 cursor-not-allowed' : 'bg-black hover:bg-zinc-800 text-white'
              }">
              ${outOfStockAll ? 'HẾT HÀNG' : '+ GIỎ HÀNG'}
            </button>
            <button onclick="buyNow(${p.id})" ${outOfStockAll ? 'disabled' : ''}
              class="py-3 rounded-full font-extrabold text-[11px] tracking-wide whitespace-nowrap ${
                outOfStockAll ? 'bg-slate-200 text-slate-500 cursor-not-allowed' : 'bg-orange-600 hover:bg-orange-700 text-white'
              }">
              MUA NGAY
            </button>
          </div>
        </div>
      </div>`;
    })
    .join('');
}

function selectVariant(productId, variantId) {
  selectedVariants[productId] = variantId;
  renderProducts();
}

function openProductModal(productId) {
  const p = products.find((item) => item.id === productId);
  if (!p) return;
  const variants = p.variants || [];
  const activeVar = variants.find((v) => v.id === selectedVariants[p.id]) || variants[0];
  const activePrice = Number(p.sale_price || p.original_price);
  const volWeight = Math.round((((p.length_cm || 33) * (p.width_cm || 22) * (p.height_cm || 12)) / 5000) * 1000);

  document.getElementById('product-modal-content').innerHTML = `
    <div class="grid grid-cols-1 md:grid-cols-2">
      <div class="bg-slate-100 h-72 md:h-full">
        <img src="${p.image_url}" alt="${p.name}" class="w-full h-full object-cover" />
      </div>
      <div class="p-6 space-y-4">
        <div class="flex justify-between items-start">
          <div>
            <span class="text-xs font-bold uppercase text-orange-600">${p.category}</span>
            <h3 class="text-xl font-black mt-0.5">${p.name}</h3>
          </div>
          <button onclick="closeProductModal()" class="text-2xl text-slate-400 hover:text-black font-bold">&times;</button>
        </div>
        <div class="flex items-baseline gap-2.5">
          <span class="text-2xl font-black">${formatVND(activePrice)}</span>
          ${p.sale_price ? `<span class="text-sm text-slate-400 line-through">${formatVND(p.original_price)}</span>` : ''}
        </div>
        <p class="text-xs text-slate-600 leading-relaxed">${p.description || ''}</p>
        <div class="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs space-y-1">
          <div class="font-bold text-slate-800">Thông số đóng gói GHN (BR-02):</div>
          <div>Trọng lượng thực: <strong>${p.weight_gram || 1200}g</strong> | Quy đổi thể tích: <strong>${volWeight}g</strong></div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${variants
            .map(
              (v) => `<button onclick="selectVariant(${p.id}, ${v.id}); openProductModal(${p.id})" ${v.stock_quantity <= 0 ? 'disabled' : ''}
                class="size-pill border rounded-lg px-3 py-1.5 text-xs ${activeVar && v.id === activeVar.id ? 'active' : ''}">
                EU ${v.size_eu} (${v.stock_quantity})
              </button>`
            )
            .join('')}
        </div>
        <button onclick="closeProductModal(); addToCart(${p.id})" class="w-full bg-black hover:bg-zinc-800 text-white py-3 rounded-full font-extrabold text-xs uppercase">
          Thêm size ${activeVar ? activeVar.size_eu : ''} vào giỏ hàng
        </button>
      </div>
    </div>`;
  document.getElementById('product-modal').classList.remove('hidden');
}

function closeProductModal() {
  document.getElementById('product-modal').classList.add('hidden');
}
