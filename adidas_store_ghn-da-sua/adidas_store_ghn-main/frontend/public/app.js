document.addEventListener('DOMContentLoaded', async () => {
  updateUserUI();
  if (authToken) {
    const me = await api('/api/auth/profile');
    if (me.ok) setCurrentUser(me.data);
  } else if (currentUser) {
    logout();
  }
  await Promise.all([loadSlides(), loadProducts(), loadProvinces()]);
  if (isAdminUser()) switchTab('admin');
  else await syncCart();
  setInterval(() => {
    if (slides.length > 1) nextSlide();
  }, 6000);
});
