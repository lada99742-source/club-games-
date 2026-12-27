/* poker-tab.js: вкладка «Покер» (на месте «Турниров»). Сам покер находится в js/poker.js. */
SCREENS.poker = {
  tab: 'poker', title: 'Покер',
  mount: function (el) {
    el.innerHTML = '<div id="pkroot"></div>';
    window.ChipalinoPoker.mount(el.firstChild);
  },
  unmount: function () { window.ChipalinoPoker.unmount(); }
};
