class I18n {
  constructor() {
    this.translations = {};
    this.currentLang = 'en';
    this.supportedLangs = ['en', 'ko', 'ja'];
  }

  async init() {
    const hashLang = window.location.hash.replace('#', '');
    const storedLang = localStorage.getItem('unlock-pdf-lang');
    const browserLang = navigator.language.split('-')[0];

    const lang = this.supportedLangs.includes(hashLang)
      ? hashLang
      : this.supportedLangs.includes(storedLang)
        ? storedLang
        : this.supportedLangs.includes(browserLang)
          ? browserLang
          : 'en';

    await this.setLang(lang);
  }

  async loadTranslation(lang) {
    if (this.translations[lang]) return this.translations[lang];
    try {
      var res = await fetch('lang/' + lang + '.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      this.translations[lang] = data;
      return data;
    } catch (e) {
      if (lang !== 'en' && this.translations['en']) {
        return this.translations['en'];
      }
      return null;
    }
  }

  async setLang(lang) {
    const translation = await this.loadTranslation(lang);
    if (!translation) return;

    this.currentLang = lang;
    localStorage.setItem('unlock-pdf-lang', lang);
    document.documentElement.lang = lang;
    window.history.replaceState(null, '', '#' + lang);

    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      var value = this.get(key);
      if (value) el.textContent = value;
    }.bind(this));

    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-placeholder');
      var value = this.get(key);
      if (value) el.placeholder = value;
    }.bind(this));

    var title = this.get('meta.title');
    var desc = this.get('meta.description');
    if (title) document.title = title;
    if (desc) {
      var metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) metaDesc.content = desc;
    }

    document.querySelectorAll('.lang-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.lang === lang);
    });
  }

  get(key) {
    var keys = key.split('.');
    var value = this.translations[this.currentLang];
    for (var i = 0; i < keys.length; i++) {
      if (!value) return null;
      value = value[keys[i]];
    }
    return value;
  }

  t(key) {
    return this.get(key) || key;
  }
}

window.i18n = new I18n();
