// ============================================================
// Модуль «Рядом» (id: 'nearby')
// Ответственный: Александр
// ============================================================
(function () {
  'use strict';
  if (!window.STHub) return;

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NEAR_KEYS = ['helperError','noGps','locating','gpsDenied','findMe','all','cafe','shops','fuel','km','places','routing','min','searching','nothing','route','selectedPoint','searchCenter','trip','searchPoint','mapLoad','placesError','addressMissing','routeNotFound','m','ev','parking','allParking','publicParking','privateParking','free','paid','nav','cafeSingle','shopSingle','fuelSingle','evSingle','parkingSingle','streetSide','nearStreet','routeError','gpsNeeded','noLocationPrompt','searchFromGps','searchFromTrip','searchFromPoint','gpsTimeout','openNow','closedNow'];
  const NEAR_TEXT = {
    ru:'Не найден nearby-api.js|Нет GPS|Определяем геопозицию…|Нет доступа к геопозиции|Найти меня|Все|Кафе|Магазины|Заправки|км|Места рядом|Строим маршрут…|мин|Поиск мест…|Ничего не найдено|Маршрут|Выбранная точка|Центр поиска|Поездка|Точка поиска|Не удалось загрузить карту|Не удалось загрузить места рядом — проверьте интернет и попробуйте ещё раз|Адрес не указан|Маршрут не найден|м|Электрозаправки|Парковки|Все парковки|Общественные|Частные|Бесплатная|Платная|Навигатор|Кафе|Магазин|Заправка|Электрозаправка|Парковка|уличная|рядом с|Ошибка сервера маршрутов|Для построения маршрута включите геолокацию|Включите геолокацию или нажмите на карту, чтобы выбрать точку поиска|Поиск от: ваше местоположение (GPS)|Поиск от города поездки:|Поиск от выбранной точки на карте|GPS, с|Открыто|Закрыто',
    en:'nearby-api.js not found|GPS unavailable|Finding your location…|Location access denied|Find me|All|Cafés|Shops|Fuel|km|Nearby places|Building route…|min|Searching places…|Nothing found|Route|Selected point|Search center|Trip|Search point|Could not load map|Could not load nearby places — check your internet connection and try again|Address unavailable|Route not found|m|EV charging|Parking|All parking|Public|Private|Free|Paid|Navigator|Café|Shop|Fuel station|EV charger|Parking|street-side|near|Routing server error|Enable location services to build a route|Enable location or tap on the map to choose a search point|Searching from: your location (GPS)|Searching from trip destination:|Searching from selected map point|GPS, s|Open|Closed',
    de:'nearby-api.js nicht gefunden|GPS nicht verfügbar|Standort wird ermittelt…|Kein Zugriff auf Standort|Meinen Standort finden|Alle|Cafés|Geschäfte|Tankstellen|km|Orte in der Nähe|Route wird berechnet…|Min.|Orte werden gesucht…|Nichts gefunden|Route|Ausgewählter Punkt|Suchzentrum|Reise|Suchpunkt|Karte konnte nicht geladen werden|Orte in der Nähe konnten nicht geladen werden — Internet prüfen und erneut versuchen|Adresse nicht angegeben|Route nicht gefunden|m|Ladestationen|Parkplätze|Alle Parkplätze|Öffentlich|Privat|Kostenlos|Kostenpflichtig|Navi|Café|Geschäft|Tankstelle|Ladestation|Parkplatz|am Straßenrand|nahe|Routenserver-Fehler|Standort aktivieren, um Route zu berechnen|Standort aktivieren oder auf die Karte tippen|Suche ab: Ihr Standort (GPS)|Suche ab Reiseziel:|Suche ab gewähltem Kartenpunkt|GPS, s|Geöffnet|Geschlossen',
    fr:'nearby-api.js introuvable|GPS indisponible|Recherche de votre position…|Accès à la position refusé|Me localiser|Tout|Cafés|Boutiques|Stations-service|km|Lieux à proximité|Calcul de l’itinéraire…|min|Recherche de lieux…|Aucun résultat|Itinéraire|Point sélectionné|Centre de recherche|Voyage|Point de recherche|Impossible de charger la carte|Impossible de charger les lieux à proximité — vérifiez Internet et réessayez|Adresse non indiquée|Itinéraire introuvable|m|Bornes de recharge|Parkings|Tous les parkings|Publics|Privés|Gratuit|Payant|GPS|Café|Boutique|Station-service|Borne de recharge|Parking|sur rue|près de|Erreur du serveur d’itinéraire|Activez la géolocalisation pour tracer un itinéraire|Activez la géolocalisation ou touchez la carte|Recherche depuis : votre position (GPS)|Recherche depuis la destination :|Recherche depuis le point choisi|GPS, s|Ouvert|Fermé',
    it:'nearby-api.js non trovato|GPS non disponibile|Ricerca della posizione…|Accesso alla posizione negato|Trova la mia posizione|Tutti|Caffè|Negozi|Carburante|km|Luoghi vicini|Calcolo itinerario…|min|Ricerca luoghi…|Nessun risultato|Itinerario|Punto selezionato|Centro ricerca|Viaggio|Punto ricerca|Impossibile caricare la mappa|Impossibile caricare i luoghi vicini — controlla Internet e riprova|Indirizzo non disponibile|Itinerario non trovato|m|Colonnine di ricarica|Parcheggi|Tutti i parcheggi|Pubblici|Privati|Gratuito|A pagamento|Navigatore|Caffè|Negozio|Distributore|Colonnina|Parcheggio|su strada|vicino a|Errore server percorso|Attiva la posizione per calcolare il percorso|Attiva la posizione o tocca la mappa|Ricerca da: la tua posizione (GPS)|Ricerca dalla destinazione:|Ricerca dal punto selezionato|GPS, s|Aperto|Chiuso',
    es:'No se encontró nearby-api.js|GPS no disponible|Buscando ubicación…|Acceso a la ubicación denegado|Encontrarme|Todos|Cafés|Tiendas|Gasolineras|km|Lugares cercanos|Calculando ruta…|min|Buscando lugares…|No se encontró nada|Ruta|Punto seleccionado|Centro de búsqueda|Viaje|Punto de búsqueda|No se pudo cargar el mapa|No se pudieron cargar lugares cercanos: revisa Internet e inténtalo de nuevo|Dirección no indicada|Ruta no encontrada|m|Puntos de carga|Aparcamientos|Todos los aparcamientos|Públicos|Privados|Gratis|De pago|Navegador|Cafetería|Tienda|Gasolinera|Punto de carga|Aparcamiento|en calle|cerca de|Error del servidor de rutas|Activa la ubicación para calcular la ruta|Activa la ubicación o toca el mapa|Buscando desde: tu ubicación (GPS)|Buscando desde el destino:|Buscando desde el punto elegido|GPS, s|Abierto|Cerrado',
    pt:'nearby-api.js não encontrado|GPS indisponível|A obter localização…|Acesso à localização negado|Encontrar-me|Todos|Cafés|Lojas|Combustível|km|Locais próximos|A calcular percurso…|min|A procurar locais…|Nada encontrado|Percurso|Ponto selecionado|Centro da pesquisa|Viagem|Ponto de pesquisa|Não foi possível carregar o mapa|Não foi possível carregar locais próximos — verifique a Internet e tente novamente|Morada não indicada|Percurso não encontrado|m|Postos de carregamento|Estacionamento|Todos os parques|Públicos|Privados|Gratuito|Pago|Navegador|Café|Loja|Posto de combustível|Posto de carregamento|Estacionamento|na rua|perto de|Erro no servidor de rotas|Ative a localização para calcular a rota|Ative a localização ou toque no mapa|A pesquisar a partir de: a sua localização (GPS)|A pesquisar a partir do destino:|A pesquisar a partir do ponto escolhido|GPS, s|Aberto|Fechado',
    pl:'Nie znaleziono nearby-api.js|GPS niedostępny|Ustalanie lokalizacji…|Brak dostępu do lokalizacji|Znajdź mnie|Wszystkie|Kawiarnie|Sklepy|Stacje paliw|km|Miejsca w pobliżu|Wyznaczanie trasy…|min|Wyszukiwanie miejsc…|Nic nie znaleziono|Trasa|Wybrany punkt|Środek wyszukiwania|Podróż|Punkt wyszukiwania|Nie udało się załadować mapy|Nie udało się wczytać pobliskich miejsc — sprawdź Internet i spróbuj ponownie|Brak adresu|Nie znaleziono trasy|m|Ładowarki|Parkingi|Wszystkie parkingi|Publiczne|Prywatne|Bezpłatny|Płatny|Nawigacja|Kawiarnia|Sklep|Stacja paliw|Ładowarka|Parking|przy ulicy|w pobliżu|Błąd serwera tras|Włącz lokalizację, aby wyznaczyć trasę|Włącz lokalizację lub dotknij mapy|Szukanie od: Twoja lokalizacja (GPS)|Szukanie od celu podróży:|Szukanie od wybranego punktu|GPS, s|Otwarte|Zamknięte',
    el:'Δεν βρέθηκε το nearby-api.js|Το GPS δεν είναι διαθέσιμο|Εντοπισμός θέσης…|Δεν επιτρέπεται η πρόσβαση στη θέση|Εντοπισμός μου|Όλα|Καφέ|Καταστήματα|Καύσιμα|χλμ.|Κοντινά μέρη|Υπολογισμός διαδρομής…|λεπ.|Αναζήτηση μερών…|Δεν βρέθηκε τίποτα|Διαδρομή|Επιλεγμένο σημείο|Κέντρο αναζήτησης|Ταξίδι|Σημείο αναζήτησης|Δεν ήταν δυνατή η φόρτωση του χάρτη|Δεν ήταν δυνατή η φόρτωση κοντινών μερών — ελέγξτε το διαδίκτυο και δοκιμάστε ξανά|Δεν υπάρχει διεύθυνση|Δεν βρέθηκε διαδρομή|μ.|Σταθμοί φόρτισης|Στάθμευση|Όλοι οι χώροι στάθμευσης|Δημόσιοι|Ιδιωτικοί|Δωρεάν|Επί πληρωμή|Πλοηγός|Καφέ|Κατάστημα|Πρατήριο καυσίμων|Σταθμός φόρτισης|Χώρος στάθμευσης|στο δρόμο|κοντά σε|Σφάλμα διακομιστή διαδρομών|Ενεργοποιήστε την τοποθεσία για διαδρομή|Ενεργοποιήστε την τοποθεσία ή πατήστε στον χάρτη|Αναζήτηση από: η τοποθεσία σας (GPS)|Αναζήτηση από τον προορισμό:|Αναζήτηση από επιλεγμένο σημείο|GPS, δ|Ανοιχτό|Κλειστό',
    tr:'nearby-api.js bulunamadı|GPS kullanılamıyor|Konum belirleniyor…|Konum erişimi reddedildi|Konumumu bul|Tümü|Kafeler|Mağazalar|Benzinlikler|km|Yakındaki yerler|Rota oluşturuluyor…|dk|Yerler aranıyor…|Sonuç bulunamadı|Rota|Seçilen nokta|Arama merkezi|Gezi|Arama noktası|Harita yüklenemedi|Yakındaki yerler yüklenemedi — interneti kontrol edip tekrar deneyin|Adres belirtilmemiş|Rota bulunamadı|m|Şarj istasyonları|Otoparklar|Tüm otoparklar|Halka açık|Özel|Ücretsiz|Ücretli|Navigasyon|Kafe|Mağaza|Benzinlik|Şarj istasyonu|Otopark|yol kenarı|yakınında|Rota sunucusu hatası|Rota oluşturmak için konumu açın|Konumu açın veya haritaya dokunun|Arama merkezi: konumunuz (GPS)|Arama merkezi (gezi yeri):|Seçilen harita noktasından arama|GPS, sn|Açık|Kapalı'
  };

  const ntxt = key => (NEAR_TEXT[typeof getLang === 'function' ? getLang() : 'ru'] || NEAR_TEXT.en).split('|')[NEAR_KEYS.indexOf(key)] || key;
  window.STNearbyText = ntxt;

  STHub.addStyles('nearby', `
    .nb-bar { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; }
    .nb-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 6px; width: 100%; }
    .nb-grid .st-btn {
      width: 100%;
      min-width: 0;
      padding: 7px 8px;
      font-size: clamp(11px, 3vw, 13px);
      display: flex;
      align-items: center;
justify-content: center;
gap: 5px;
white-space: nowrap;
overflow: hidden;
text-overflow: ellipsis;
}
.nb-filters { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; width: 100%; }
.nb-filters .st-input { width: auto; padding: 6px 10px; margin: 0; font-size: 13px; }
#nb-rad { margin-left: auto; }
.nb-origin { font-size: 12px; opacity: 0.85; margin-bottom: 8px; padding: 6px 10px; border-radius: 8px; background: rgba(128,128,128,0.1); }
.nb-map-box { width: 100%; height: 320px; border-radius: 12px; overflow: hidden; border: 1px solid rgba(128,128,128,0.25); margin-bottom: 12px; background: #e5e3df; }
#nb-map { width: 100%; height: 100%; z-index: 1; }
.nb-pin { display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; color: #fff; font-size: 14px; border: 2px solid #fff; box-shadow: 0 2px 5px rgba(0,0,0,0.35); }
.nb-route { display: none; justify-content: space-between; align-items: center; padding: 8px 12px; margin-bottom: 10px; border-radius: 8px; background: rgba(41, 128, 185, 0.12); font-size: 13px; }
    .nb-card-on { outline: 2px solid #2980b9; }
    .nb-origin { font-size: 12px; opacity: 0.85; margin-bottom: 8px; padding: 6px 10px; border-radius: 8px; background: rgba(128,128,128,0.1); }
    .nb-st-open { color: #27ae60; font-weight: 600; }
    .nb-st-closed { color: #e74c3c; font-weight: 600; }
  `);

  function loadHelper() {
    if (window.NearbyAPI) return Promise.resolve(window.NearbyAPI);
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = '/js/modules/nearby-api.js?v=151';
      s.onload = () => res(window.NearbyAPI);
      s.onerror = () => rej(new Error(ntxt('helperError')));
      document.head.appendChild(s);
    });
  }

  STHub.registerService('nearby', ctx => {

    let lat = null, lon = null, gpsLat = null, gpsLon = null, originMode = 'none';
    let type = ctx.store.get('type', 'all'), radius = ctx.store.get('radius', 2000);
    let pAccess = ctx.store.get('pAccess', 'all'), gpsTimeout = ctx.store.get('gpsTimeout', 10000);
    let map, layer, uMark, circle, rLine, ready = false, reloadFn = null;

    const locate = manual => new Promise(resolve => {
      if (!('geolocation' in navigator)) {
        if (manual) ctx.toast(ntxt('noGps'));
        return resolve(false);
      }
      if (manual) ctx.toast(ntxt('locating'));
      navigator.geolocation.getCurrentPosition(p => {
        gpsLat = p.coords.latitude; gpsLon = p.coords.longitude;
        lat = gpsLat; lon = gpsLon; originMode = 'gps';
        if (manual && ready && reloadFn) reloadFn(true);
        resolve(true);
      }, () => {
        if (manual) ctx.toast(ntxt('gpsDenied'));
        resolve(false);
      }, { enableHighAccuracy: true, timeout: gpsTimeout, maximumAge: 60000 });
    });

    ctx.openScreen({
      title: ctx.title,
      action: { icon: 'locate-fixed', label: ntxt('findMe'), onClick: () => locate(true) },
      async render(body) {
        body.innerHTML = [
          '<div class="nb-bar">',
          '  <div class="nb-grid">',
          `    <button class="st-btn ${type === 'all' ? '' : 'st-btn-g'}" data-t="all" title="${esc(ntxt('all'))}">🌍 ${esc(ntxt('all'))}</button>`,
          `    <button class="st-btn ${type === 'cafe' ? '' : 'st-btn-g'}" data-t="cafe" title="${esc(ntxt('cafe'))}">☕ ${esc(ntxt('cafe'))}</button>`,
          `    <button class="st-btn ${type === 'shop' ? '' : 'st-btn-g'}" data-t="shop" title="${esc(ntxt('shops'))}">🛒 ${esc(ntxt('shops'))}</button>`,
          `    <button class="st-btn ${type === 'fuel' ? '' : 'st-btn-g'}" data-t="fuel" title="${esc(ntxt('fuel'))}">⛽ ${esc(ntxt('fuel'))}</button>`,
          `    <button class="st-btn ${type === 'ev' ? '' : 'st-btn-g'}" data-t="ev" title="${esc(ntxt('ev'))}">🔌 ${esc(ntxt('ev'))}</button>`,
          `    <button class="st-btn ${type === 'parking' ? '' : 'st-btn-g'}" data-t="parking" title="${esc(ntxt('parking'))}">🅿️ ${esc(ntxt('parking'))}</button>`,
          '  </div>',
          '  <div class="nb-filters">',
          `    <select class="st-input" id="nb-pacc" style="display:${type === 'parking' ? 'inline-block' : 'none'};">`,
          `      <option value="all" ${pAccess === 'all' ? 'selected' : ''}>${esc(ntxt('allParking'))}</option>`,
          `      <option value="public" ${pAccess === 'public' ? 'selected' : ''}>${esc(ntxt('publicParking'))}</option>`,
          `      <option value="private" ${pAccess === 'private' ? 'selected' : ''}>${esc(ntxt('privateParking'))}</option>`,
          '    </select>',
          `    <select class="st-input" id="nb-gpst" title="${esc(ntxt('gpsTimeout'))}">`,
          `      <option value="4000" ${gpsTimeout === 4000 ? 'selected' : ''}>4 ${esc(ntxt('gpsTimeout'))}</option>`,
          `      <option value="10000" ${gpsTimeout === 10000 ? 'selected' : ''}>10 ${esc(ntxt('gpsTimeout'))}</option>`,
          `      <option value="15000" ${gpsTimeout === 15000 ? 'selected' : ''}>15 ${esc(ntxt('gpsTimeout'))}</option>`,
          `      <option value="20000" ${gpsTimeout === 20000 ? 'selected' : ''}>20 ${esc(ntxt('gpsTimeout'))}</option>`,
          '    </select>',
          '    <select class="st-input" id="nb-rad">',
          `      <option value="1000" ${radius === 1000 ? 'selected' : ''}>1 ${esc(ntxt('km'))}</option>`,
          `      <option value="2000" ${radius === 2000 ? 'selected' : ''}>2 ${esc(ntxt('km'))}</option>`,
          `      <option value="5000" ${radius === 5000 ? 'selected' : ''}>5 ${esc(ntxt('km'))}</option>`,
          `      <option value="10000" ${radius === 10000 ? 'selected' : ''}>10 ${esc(ntxt('km'))}</option>`,
          '    </select>',
          '  </div>',
          '</div>',
          '<div class="nb-origin" id="nb-origin" style="display:none;"></div>',
          '<div class="nb-route" id="nb-rbar"><span id="nb-rtxt"></span><button class="st-btn st-btn-g" id="nb-roff" style="padding:4px 8px;font-size:12px;">✖</button></div>',
          '<div class="nb-map-box"><div id="nb-map"></div></div>',
          `<div class="st-card-title" id="nb-ttl" style="margin-bottom:8px;">${esc(ntxt('places'))}</div>`,
          '<div id="nb-list"></div>'
        ].join('\n');

                const clearRoute = () => { if (rLine && map) { map.removeLayer(rLine); rLine = null; } body.querySelector('#nb-rbar').style.display = 'none'; };
        const updateOriginBanner = () => {
          const el = body.querySelector('#nb-origin');
          if (originMode === 'gps') { el.textContent = ntxt('searchFromGps'); el.style.display = 'block'; }
          else if (originMode === 'trip' && ctx.trip?.dest) { el.textContent = `${ntxt('searchFromTrip')} ${ctx.trip.dest}`; el.style.display = 'block'; }
          else if (originMode === 'point') { el.textContent = ntxt('searchFromPoint'); el.style.display = 'block'; }
          else { el.style.display = 'none'; }
        };

        body.querySelectorAll('.nb-bar button[data-t]').forEach(b => b.onclick = () => {
          type = b.dataset.t; ctx.store.set('type', type);
          body.querySelectorAll('.nb-bar button[data-t]').forEach(x => x.classList.toggle('st-btn-g', x.dataset.t !== type));
          body.querySelector('#nb-pacc').style.display = type === 'parking' ? 'inline-block' : 'none';
          if (ready && reloadFn) reloadFn(false);
        });
        body.querySelector('#nb-pacc').onchange = e => { pAccess = e.target.value; ctx.store.set('pAccess', pAccess); if (ready && reloadFn) reloadFn(false); };
        body.querySelector('#nb-gpst').onchange = e => { gpsTimeout = +e.target.value; ctx.store.set('gpsTimeout', gpsTimeout); };
        body.querySelector('#nb-rad').onchange = e => { radius = +e.target.value; ctx.store.set('radius', radius); clearRoute(); if (ready && reloadFn) reloadFn(true); };
        body.querySelector('#nb-roff').onclick = clearRoute;

        let api;
        try { api = await loadHelper(); await api.ensureLeaflet(); }
        catch (e) { body.querySelector('#nb-list').innerHTML = `<div class="st-empty"><div>${esc(e.message)}</div></div>`; return; }

        map = L.map('nb-map').setView(new Array(20, 0), 2);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OSM' }).addTo(map);
        layer = L.layerGroup().addTo(map);
        setTimeout(() => map?.invalidateSize(), 200);


        const updateCenter = (lbl, fit) => {
          if (lat == null || lon == null) return;
          if (uMark) map.removeLayer(uMark); if (circle) map.removeLayer(circle);
          circle = L.circle(new Array(lat, lon), { radius, color: '#3498db', weight: 1, fillOpacity: 0.08 }).addTo(map);
          uMark = L.circleMarker(new Array(lat, lon), { radius: 8, color: '#fff', weight: 2, fillColor: '#e74c3c', fillOpacity: 1 }).addTo(map).bindPopup(`<b>${esc(lbl)}</b>`);
          if (fit) map.fitBounds(circle.getBounds(), { padding: new Array(15, 15) });
          updateOriginBanner();
        };
        const openNav = p => {
          const isApple = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document;
          const url = isApple
            ? 'https://' + ['maps', 'apple', 'com'].join('.') + `/?daddr=${p.lat},${p.lon}&q=${encodeURIComponent(p.name)}`
            : 'https://' + ['www', 'google', 'com'].join('.') + `/maps/dir/?api=1&destination=${p.lat},${p.lon}`;
          window.open(url, '_blank', 'noopener');
        };

        const buildRoute = async p => {
          if (gpsLat == null || gpsLon == null) {
            const ok = await locate(false);
            if (!ok || gpsLat == null || gpsLon == null) { ctx.toast(ntxt('gpsNeeded')); return; }
          }
          ctx.toast(ntxt('routing'));
          try {
            const r = await api.fetchRoute(gpsLat, gpsLon, p.lat, p.lon);
            clearRoute();
            rLine = L.polyline(r.coords, { color: '#2980b9', weight: 5, opacity: 0.85 }).addTo(map);
            map.fitBounds(rLine.getBounds(), { padding: new Array(30, 30) });
            body.querySelector('#nb-rtxt').textContent = `${p.name}: ${api.fmtDist(r.distance)} (~${r.mins} ${ntxt('min')})`;
            body.querySelector('#nb-rbar').style.display = 'flex';
          } catch (e) { ctx.toast(e.message); }
        };

        const formatHoursHtml = p => {
          if (!p.hours && p.isOpen == null) return '';
          const st = p.isOpen === true ? `<span class="nb-st-open">🟢 ${esc(ntxt('openNow'))}</span>`
            : p.isOpen === false ? `<span class="nb-st-closed">🔴 ${esc(ntxt('closedNow'))}</span>` : '';
          const raw = p.hours ? `🕒 ${esc(p.hours)}` : '';
          return ' • ' + [st, raw].filter(Boolean).join(' ');
        };

        const loadPlaces = async () => {
          const list = body.querySelector('#nb-list');
          if (lat == null || lon == null) {
            body.querySelector('#nb-ttl').textContent = ntxt('places');
            list.innerHTML = `<div class="st-empty"><div>${esc(ntxt('noLocationPrompt'))}</div></div>`;
            return;
          }
          list.innerHTML = `<div class="st-empty"><div>${ntxt('searching')}</div></div>`;
          layer.clearLayers();
          try {
            let places = await api.fetchPlaces(lat, lon, type, radius);
            if (type === 'parking') {
              const isPriv = p => /^(private|customers|permit|no)$/i.test(p.access);
              if (pAccess === 'public') places = places.filter(p => !isPriv(p));
              if (pAccess === 'private') places = places.filter(p => isPriv(p));
            }
            body.querySelector('#nb-ttl').textContent = `${ntxt('places')} (${places.length})`;
            if (!places.length) { list.innerHTML = `<div class="st-empty"><div>${ntxt('nothing')}</div></div>`; return; }
            list.innerHTML = '';
            places.forEach(p => {
              const st = p.category === 'Кафе' ? { c: '#e67e22', e: '☕', label: ntxt('cafeSingle') }
                : p.category === 'Заправка' ? { c: '#2980b9', e: '⛽', label: ntxt('fuelSingle') }
                : p.category === 'Электрозаправка' ? { c: '#16a085', e: '🔌', label: ntxt('evSingle') }
                : p.category === 'Парковка' ? { c: '#34495e', e: '🅿️', label: ntxt('parkingSingle') }
                : { c: '#27ae60', e: '🛒', label: ntxt('shopSingle') };
              const streetSideTxt = p.category === 'Парковка' && p.parkingType === 'street_side' ? ' • ' + ntxt('streetSide') : '';
              const feeTxt = /^no$/i.test(p.fee) ? ' • ' + ntxt('free') : /^(yes|conditional)$/i.test(p.fee) ? ' • ' + ntxt('paid') : '';
              const baseMeta = esc(`${st.label}${streetSideTxt}${feeTxt}`);
              const hoursHtml = formatHoursHtml(p);
              const icon = L.divIcon({ className: '', html: `<div class="nb-pin" style="background:${st.c}">${st.e}</div>`, iconSize: new Array(32, 32), iconAnchor: new Array(16, 16), popupAnchor: new Array(0, -16) });
             
              const m = L.marker(new Array(p.lat, p.lon), { icon }).bindPopup(`<b>${esc(p.name)}</b><br>${baseMeta}${hoursHtml} • ${api.fmtDist(p.distance)}<br>${esc(p.address)}<br><a href="#" class="nb-pop-nav" style="color:#2980b9;font-weight:600;">↗ ${ntxt('nav')}</a>`).addTo(layer);
              m.on('popupopen', e => { const a = e.popup.getElement()?.querySelector('.nb-pop-nav'); if (a) a.onclick = ev => { ev.preventDefault(); openNav(p); }; });

              const card = document.createElement('div');
              card.className = 'st-card'; card.style.cssText = 'cursor:pointer;margin-bottom:8px;';
              card.innerHTML = `<div class="st-row" style="padding:0;"><span class="st-row-ic">${st.e}</span><span class="st-row-txt"><span class="st-row-ttl">${esc(p.name)} <span class="st-muted">(${api.fmtDist(p.distance)})</span></span><span class="st-muted" style="font-size:12px;">${baseMeta}${hoursHtml} • ${esc(p.address)}</span></span><div style="display:flex;gap:4px;flex-shrink:0;"><button class="st-btn st-btn-g nb-go" style="padding:6px 8px;font-size:12px;">🧭 ${ntxt('route')}</button><button class="st-btn st-btn-g nb-nav" style="padding:6px 8px;font-size:12px;" title="${ntxt('nav')}">↗ ${ntxt('nav')}</button></div></div>`;
              card.onclick = () => { body.querySelectorAll('.st-card').forEach(x => x.classList.remove('nb-card-on')); card.classList.add('nb-card-on'); map.flyTo(new Array(p.lat, p.lon), 16, { duration: 0.7 }); m.openPopup(); };
              card.querySelector('.nb-go').onclick = e => { e.stopPropagation(); buildRoute(p); };
              card.querySelector('.nb-nav').onclick = e => { e.stopPropagation(); openNav(p); };
              list.appendChild(card);
            });
          } catch (e) { list.innerHTML = `<div class="st-empty"><div>${esc(e.message)}</div></div>`; }
        };

        reloadFn = fit => {
          const lbl = originMode === 'gps' ? ntxt('searchPoint')
            : originMode === 'trip' ? `${ntxt('trip')}: ${ctx.trip?.dest || ''}`
            : ntxt('selectedPoint');
          updateCenter(lbl, fit);
          loadPlaces();
        };

        map.on('click', e => { lat = e.latlng.lat; lon = e.latlng.lng; originMode = 'point'; clearRoute(); reloadFn(false); });

        body.querySelector('#nb-list').innerHTML = `<div class="st-empty"><div>${ntxt('locating')}</div></div>`;
        const hasGps = await locate(false);
        if (!hasGps && ctx.trip?.dest) {
          const c = await api.geocodeCity(ctx.trip.dest);
          if (c) { lat = c.lat; lon = c.lon; originMode = 'trip'; }
        }
        ready = true;
        if (lat != null && lon != null) reloadFn(true);
        else { updateOriginBanner(); loadPlaces(); }
      }
    });
  });
})();