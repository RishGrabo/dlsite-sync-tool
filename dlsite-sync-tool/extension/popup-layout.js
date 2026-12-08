// Establish intrinsic popup dimensions before the first layout; viewport units
// cannot size a browser-action popup whose viewport is itself content-sized.
if (new URLSearchParams(location.search).get('view') === 'popup') {
  document.documentElement.classList.add('dlm-popup');
}
