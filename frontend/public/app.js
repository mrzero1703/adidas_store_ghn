document.addEventListener('DOMContentLoaded', async () => {
  updateUserUI();
  renderEmailInbox();
  await Promise.all([loadSlides(), loadProducts(), loadCoupons(), loadProvinces()]);
  renderCart();
  if (isAdminUser()) switchTab('admin');
  setInterval(() => {
    if (slides.length > 1) nextSlide();
  }, 6000);
});
