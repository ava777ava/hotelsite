// Повторный запуск доступен и с клавиатуры. Кнопка появляется после загрузки крыши.
class FligelHouse extends HTMLElement {
  connectedCallback() {
    if (this.childElementCount) return;
    const house = new Image();
    house.alt = '';
    house.width = 1536;
    house.height = 1024;
    house.src = '/static/welcome/guesthouse.webp';
    const vane = document.createElement('button');
    vane.type = 'button';
    vane.className = 'vane';
    vane.setAttribute('aria-label', 'Покрутить флюгер');
    vane.innerHTML = '<span class="mast"><span class="compass"></span><span class="rooster"></span></span>';
    vane.addEventListener('click', () => {
      for (const motion of vane.getAnimations({ subtree: true })) {
        motion.currentTime = 0;
        motion.play();
      }
    });
    house.onload = () => this.append(vane);
    this.append(house);
  }
}
window.customElements.define('fligel-house', FligelHouse);
