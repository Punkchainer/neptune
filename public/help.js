// Neptune · Centro de ayuda (Kit de desarrollo). Plain data + a renderer; app.js shows it
// in the "Ayuda" view. Everything here describes what the code really does.
(() => {
  const code = (txt, lang = '') => `<div class="h-code"><div class="h-code-bar"><span>${lang}</span><button type="button" class="h-copy" data-copy-code>Copiar</button></div><pre><code>${txt.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre></div>`;
  const note = (kind, title, body) => `<div class="h-note ${kind}"><b>${title}</b><div>${body}</div></div>`;
  const steps = (list) => `<ol class="h-steps">${list.map((s) => `<li><div><b>${s[0]}</b><p>${s[1]}</p></div></li>`).join('')}</ol>`;
  const table = (head, rows) => `<div class="h-table"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const kbd = (t) => `<code class="h-k">${t}</code>`;

  const S = [];
  const add = (group, id, title, lead, body) => S.push({ group, id, title, lead, body });

  // ------------------------------------------------------------------ Primeros pasos
  add('Primeros pasos', 'que-es', 'Qué es Neptune',
    'Un kit de desarrollo open source que ejecuta la Estrategia 3K en tu propio servidor.',
    `<p>Neptune recibe cada setup de tu proveedor por un webhook firmado y lo convierte en <b>una sola operación</b> en Bitunix: una orden limit en el precio de entrada, con su stop y su objetivo, y la gestión que tú configures (TPs parciales, break-even, stop escalonado y límites de seguridad).</p>
    <div class="h-grid3">
      <div class="h-card"><span class="h-ic">◎</span><b>Una orden por setup</b><p>Cada setup entra una vez. Los avisos repetidos o duplicados se ignoran.</p></div>
      <div class="h-card"><span class="h-ic">◇</span><b>TPs parciales</b><p>Hasta 5 take profits, cada uno con su distancia en R y su % de cobro.</p></div>
      <div class="h-card"><span class="h-ic">▣</span><b>Tu servidor, tus claves</b><p>Todo se guarda en tu VPS. Nada sale de él salvo las órdenes a Bitunix.</p></div>
    </div>
    ${note('info', 'Simulación por defecto', 'Neptune arranca en <b>simulación</b>: opera en papel con los precios reales de Bitunix y sin dinero. El modo real se activa a mano y pide confirmación.')}`);

  add('Primeros pasos', 'inicio-rapido', 'Inicio rápido',
    'De cero a tu primer setup en unos minutos.',
    steps([
      ['Instala Neptune en tu VPS', `Un comando instala Docker si falta, descarga Neptune y lo arranca. Ver <a href="#h-instalacion">Instalación</a>.`],
      ['Entra al panel', 'Abre <code>http://IP-DE-TU-VPS:8080</code> y usa la contraseña que te mostró el instalador.'],
      ['Conecta la Plataforma', 'En <b>Conexión</b> copia tu código de conexión y pégalo en la Plataforma, en <b>Configuración › Webhooks › Kit de Desarrollo</b>.'],
      ['Configura la estrategia', 'En <b>Estrategia</b> elige grados, tamaño, TPs, break-even y límites. Guarda.'],
      ['Prueba el flujo', 'En <b>Conexión › Probar el flujo</b> lanza un setup de prueba en BTC y míralo en <b>Inicio</b>.'],
      ['Cuando estés listo, modo real', 'Guarda tus claves de Bitunix, pulsa <b>Probar conexión</b> y después <b>Pasar a real</b> escribiendo ACEPTO.'],
    ]));

  add('Primeros pasos', 'instalacion', 'Instalación',
    'Ubuntu o Debian con acceso root. 1 GB de RAM es suficiente.',
    `${code('curl -fsSL https://raw.githubusercontent.com/Punkchainer/neptune/main/install.sh | sudo bash', 'bash')}
    <p>El instalador:</p>
    <ul class="h-list"><li>instala Docker si no está;</li><li>descarga Neptune en ${kbd('/opt/neptune')};</li><li>genera una contraseña del panel y la guarda en ${kbd('/opt/neptune/.env')};</li><li>arranca el contenedor ${kbd('neptune')} y abre el puerto 8080 en ufw si está activo;</li><li>te muestra la URL del panel, la contraseña y la URL del webhook.</li></ul>
    ${note('warn', 'Firewall del proveedor del VPS', 'Si tu proveedor de VPS tiene un firewall propio (panel web), abre allí también el puerto <b>8080/TCP</b>. Si no, los webhooks no llegarán.')}
    <h4>Sin Docker</h4>
    ${code('git clone https://github.com/Punkchainer/neptune && cd neptune\nDASHBOARD_PASSWORD=tu-clave PORT=8080 node src/server.mjs', 'bash')}
    <p class="h-muted">Necesita Node 20 o superior. Neptune no tiene dependencias externas.</p>`);

  // ------------------------------------------------------------------ Conexión
  add('Conexión', 'proveedor', 'Proveedor de setups',
    'De dónde salen los setups que opera Neptune.',
    `<p>El proveedor de Neptune es la <b>Plataforma</b>, con su <b>Estrategia 3K</b>. Cada vez que la estrategia abre o cierra un setup, la Plataforma envía un aviso firmado a tu Neptune.</p>
    ${steps([
      ['Copia tu código', 'En <b>Conexión</b>, pulsa <b>Copiar</b> en el código de conexión (empieza por <code>NEP-</code>).'],
      ['Pégalo en la Plataforma', 'En <b>Configuración › Webhooks</b>, pulsa <b>Kit de Desarrollo</b>, pega el código y pulsa <b>Conectar</b>.'],
      ['Listo', 'La Plataforma envía un aviso de prueba y Neptune pasa a <b>Conectada</b>. Los setups de la Estrategia 3K llegarán solos.'],
    ])}
    ${note('info', 'Qué lleva el código', 'La dirección de tu Neptune y su clave de firma, que Neptune crea solo. Con ella comprueba que cada aviso viene de la Plataforma: nadie puede abrir operaciones enviando avisos falsos a tu IP. No compartas el código; si lo has hecho, pulsa <b>Generar uno nuevo</b> y conéctalo otra vez.')}
    ${note('warn', 'Abre el panel con tu IP pública', 'El código usa la dirección con la que abres el panel. Entra con <code>http://IP-DE-TU-VPS:8080</code>, no con localhost ni un túnel.')}
    <p class="h-muted">Necesita el plan Pro de la Plataforma, porque la Estrategia 3K es Pro.</p>`);

  add('Conexión', 'bitunix', 'Cuenta de Bitunix',
    'Solo hace falta para el modo real.',
    `${steps([
      ['Crea la API key', 'En Bitunix › API, crea una clave con permiso de <b>futuros / trading</b>.'],
      ['Sin retiros', 'No actives el permiso de <b>retiro</b>. Neptune nunca lo necesita.'],
      ['Limita por IP', 'Si puedes, restringe la clave a la IP pública de tu VPS.'],
      ['Guarda y prueba', 'Pega la key y el secret en <b>Conexión › Cuenta de Bitunix</b>, pulsa <b>Guardar</b> y después <b>Probar conexión</b>: verás tu saldo disponible en USDT.'],
    ])}
    ${note('warn', 'Modo de posición', 'Usa la cuenta de futuros en modo <b>one-way</b> (posición única). Neptune abre una sola posición por par.')}
    <p class="h-muted">Las claves se guardan en tu servidor (archivo ${kbd('secrets.json')} con permisos 600). En el panel solo se ven enmascaradas.</p>`);

  add('Conexión', 'modos', 'Simulación y modo real',
    'Mismo motor, mismas reglas; cambia dónde se ejecutan las órdenes.',
    `${table(['', 'Simulación', 'Real'], [
      ['Precios', 'Mark price real de Bitunix', 'Mark price real de Bitunix'],
      ['Órdenes', 'Simuladas por Neptune', 'En tu cuenta de Bitunix'],
      ['Entrada', 'Se llena cuando el precio cruza la entrada', 'Orden limit GTC en el libro'],
      ['Stop y objetivo', 'Vigilados por Neptune', 'Puestos en Bitunix con la orden'],
      ['TPs parciales', 'Vigilados por Neptune', 'Órdenes limit reduce-only'],
      ['Saldo', 'Saldo simulado (editable)', 'Tu saldo disponible'],
    ])}
    <p>Para activar el modo real hacen falta las claves de Bitunix y escribir <b>ACEPTO</b>. Cambiar de modo <b>no</b> toca las operaciones abiertas: cada una sigue en el modo en que se abrió.</p>
    ${note('danger', 'Riesgo', 'Operar con apalancamiento puede hacerte perder todo el margen que uses. Prueba antes en simulación y empieza con poco margen.')}`);

  // ------------------------------------------------------------------ Estrategia
  add('Estrategia', 'ciclo', 'Ciclo de una operación',
    'Qué pasa desde que llega un setup hasta que se cierra.',
    `<div class="h-flow">
      <div><span>1</span><b>Aviso</b><p>Llega el setup firmado.</p></div><i>→</i>
      <div><span>2</span><b>Filtros</b><p>Grados, lados, monedas, cupo y límites.</p></div><i>→</i>
      <div><span>3</span><b>Limit pendiente</b><p>Orden en el precio de entrada con stop y objetivo.</p></div><i>→</i>
      <div><span>4</span><b>Abierta</b><p>Se llenó: se activan los TPs.</p></div><i>→</i>
      <div><span>5</span><b>Gestión</b><p>TPs, break-even, stop escalonado.</p></div><i>→</i>
      <div><span>6</span><b>Cerrada</b><p>Objetivo, stop o cierre de la estrategia.</p></div>
    </div>
    <h4>La orden limit pendiente se cancela si…</h4>
    <ul class="h-list"><li>no se llena en el tiempo configurado (<b>Limit sin llenar · cancelar tras</b>, 30 min por defecto);</li><li>la estrategia cierra el setup antes de que se llene;</li><li>en simulación, el precio toca el stop antes de llegar a la entrada;</li><li>la cancelas tú desde Inicio.</li></ul>
    <p>Neptune revisa precios y órdenes cada <b>3 segundos</b>.</p>`);

  add('Estrategia', 'filtros', 'Qué setups abre',
    'Cada setup pasa estos controles, en este orden. Si uno falla, se registra el motivo y no se abre.',
    table(['Control', 'Qué comprueba'], [
      ['No repetido', 'Ese setup no se recibió antes. Cada setup se ejecuta una sola vez, aunque el aviso llegue dos veces o Neptune se reinicie.'],
      ['Neptune activo', 'El interruptor <b>Neptune activo</b> está encendido. En pausa, los avisos se registran pero no se opera.'],
      ['Grado', 'El grado del setup está entre los elegidos (CONF+, CONF, ENTRADA, WATCH).'],
      ['Lado', 'LONG o SHORT están permitidos.'],
      ['Monedas', 'La moneda está en tu lista (si la usas) y no está excluida.'],
      ['Cupo', 'Hay hueco: operaciones activas (abiertas + limits pendientes) por debajo del máximo.'],
      ['Un par a la vez', 'No hay otra operación activa en el mismo par.'],
      ['Pérdida del día', 'La suma de R de las operaciones cerradas hoy (día UTC) no llega al límite.'],
      ['Aviso a tiempo', 'El setup no es más antiguo que <b>Aviso caducado tras</b> (180 s por defecto).'],
      ['Niveles coherentes', 'LONG: stop &lt; entrada &lt; objetivo. SHORT: objetivo &lt; entrada &lt; stop.'],
      ['Precio dentro', 'El precio actual no ha pasado ya el stop ni el objetivo.'],
      ['Claves', 'En modo real, las claves de Bitunix están guardadas.'],
    ]));

  add('Estrategia', 'tamano', 'Tamaño de la posición',
    'Dos formas de calcularlo.',
    `${table(['Modo', 'Fórmula', 'Ejemplo'], [
      ['Margen fijo', 'cantidad = margen × apalancamiento ÷ entrada', '10 USDT × 10x ÷ 50 000 = 0,002 BTC'],
      ['Riesgo %', 'cantidad = saldo × riesgo % ÷ |entrada − stop|', '1 000 × 1 % ÷ 250 = 0,04 BTC → si toca el stop pierdes 10 USDT'],
    ])}
    <ul class="h-list"><li>La cantidad se redondea hacia abajo a los decimales del par en Bitunix.</li><li>Si queda por debajo del mínimo del par, no se abre (el Registro lo dice: «sube el margen»).</li><li>El apalancamiento nunca supera el máximo del par.</li><li>En modo real, el riesgo % usa tu saldo disponible; en simulación, el saldo simulado.</li></ul>`);

  add('Estrategia', 'take-profits', 'Take profits parciales',
    'Hasta 5 TPs. Cada uno se mide en R y cobra un % de la posición.',
    `<p><b>1R</b> es la distancia entre tu entrada y el stop. Un TP a 2R está al doble de esa distancia a favor. Cada TP cobra el <b>% de la posición original</b> que elijas; lo que no cobres en los TPs se cierra en el objetivo del setup.</p>
    <h4>Ejemplo · LONG con entrada 100 y stop 98 (1R = 2)</h4>
    ${table(['TP', 'Distancia', 'Precio', '% de cobro', 'Queda abierto'], [
      ['TP1', '1R', '102', '50 %', '50 %'],
      ['TP2', '2R', '104', '25 %', '25 %'],
      ['Objetivo', '—', '106', 'resto', '0 %'],
    ])}
    <ul class="h-list"><li>Los TPs se ordenan de menor a mayor R.</li><li>La suma de % no puede pasar del 100 %.</li><li>Un TP que queda más allá del objetivo del setup se omite (lo cubre el objetivo).</li><li>Si un tramo queda por debajo del mínimo de Bitunix, o dejaría el resto por debajo del mínimo, ese TP se omite.</li><li>En real, cada TP es una orden limit <b>reduce-only</b> que se coloca cuando se llena la entrada.</li></ul>`);

  add('Estrategia', 'proteger', 'Break-even y stop escalonado',
    'Cómo se mueve el stop a medida que cobras.',
    `${table(['Opción', 'Qué hace'], [
      ['Stop a break-even', 'Después del TP que elijas (por defecto el TP1), el stop pasa a tu entrada más un pequeño margen para cubrir comisiones (0,05 % por defecto).'],
      ['Stop escalonado', 'A partir del TP2, tras cada TP el stop sube al precio del TP anterior. Ej.: tras el TP2, el stop pasa al TP1.'],
      ['Cerrar con la estrategia', 'Si la Estrategia 3K cierra el setup, Neptune cierra a mercado lo que quede. Si lo apagas, tu operación sigue con sus órdenes.'],
    ])}
    <p>El stop solo se mueve a favor, nunca hacia atrás.</p>
    ${note('info', 'Doble protección en real', 'Neptune mueve el stop en Bitunix. Si Bitunix no aceptara el cambio, Neptune lo vigila igualmente y cierra a mercado si el precio vuelve a ese nivel.')}`);

  add('Estrategia', 'limites', 'Límites de seguridad',
    'Frenos para que un mal día no se convierta en uno peor.',
    table(['Límite', 'Por defecto', 'Para qué sirve'], [
      ['Máx. operaciones activas', '3', 'Cuenta abiertas y limits pendientes.'],
      ['Pérdida máx. del día', '3R', 'Al llegar, no abre más hasta el día siguiente (UTC).'],
      ['Aviso caducado tras', '180 s', 'Ignora avisos que llegan tarde.'],
      ['Limit sin llenar', '30 min', 'Cancela la entrada si no se llena a tiempo.'],
    ]));

  // ------------------------------------------------------------------ Panel
  add('Panel', 'inicio', 'Inicio',
    'Tu resumen en vivo.',
    table(['Bloque', 'Qué muestra'], [
      ['Resultado', 'USDT ganados o perdidos en operaciones cerradas, en simulación o en real.'],
      ['Total R · Acierto · Activas · Hoy', 'Suma de R, % de operaciones ganadoras, cupo en uso y R del día.'],
      ['Salidas', 'Cómo terminaron: objetivo, TP cobrado, break-even, stop o no entró (limit cancelada).'],
      ['Curva', 'Resultado acumulado de las últimas 200 operaciones cerradas.'],
      ['Cupo de posiciones', 'Abiertas, limits pendientes y huecos libres.'],
      ['Posiciones activas', 'Escalera de cada operación: stop, entrada, TPs (los cobrados en verde) y objetivo, con el precio en vivo. Puedes cerrar o cancelar desde aquí.'],
      ['Registro en vivo', 'Cada aviso recibido y cada acción de Neptune.'],
    ]));

  add('Panel', 'registro-ayuda', 'Leer el Registro',
    'Cada línea dice qué pasó y por qué.',
    table(['Color', 'Significado'], [
      ['<span class="h-dot g"></span> Verde', 'Orden puesta, entrada ejecutada, TP cobrado, stop movido.'],
      ['<span class="h-dot w"></span> Blanco', 'Operación cerrada.'],
      ['<span class="h-dot a"></span> Ámbar', 'Aviso: limit cancelada o algo que Neptune gestionó por su cuenta.'],
      ['<span class="h-dot r"></span> Rojo', 'Error: por ejemplo, Bitunix rechazó una orden.'],
      ['<span class="h-dot b"></span> Azul', 'Aviso recibido del proveedor.'],
      ['<span class="h-dot n"></span> Gris', 'Setup no abierto, con el motivo.'],
    ]));

  // ------------------------------------------------------------------ Desarrollo
  add('Kit de desarrollo', 'webhook', 'Formato del webhook',
    'Lo que recibe Neptune en POST /webhook.',
    `${table(['Cabecera', 'Valor'], [
      ['Content-Type', 'application/json'],
      ['X-Webhook-Signature', 'sha256=&lt;HMAC-SHA256 del cuerpo exacto con tu clave whsec_&gt;'],
      ['X-Webhook-Event', 'threek'],
    ])}
    ${code(`{
  "event": "threek",
  "id": "evt_…",                 // único por aviso: los repetidos se ignoran
  "sentAt": "2026-12-02T10:15:00Z",
  "text": "Estrategia 3K · nuevo setup en BTCUSDT…",
  "data": {
    "status": "open",            // "open" al abrirse, "closed" al cerrarse
    "setupId": "…",              // el mismo en la apertura y en el cierre
    "pair": "BTCUSDT", "coin": "BTC",
    "side": "LONG",              // LONG | SHORT
    "grade": "CONF",             // CONF+ | CONF | WATCH | ENTRADA
    "entry": 60000, "sl": 59400, "tp": 60600,
    "openedAt": "2026-12-02T10:15:00Z"
  }
}`, 'json')}
    ${table(['Respuesta', 'Cuándo'], [
      ['200', 'Aceptado (se procesa después de responder).'],
      ['400', 'No es el formato de Neptune.'],
      ['401', 'Firma inválida.'],
      ['413', 'Cuerpo de más de 64 KB.'],
      ['503', 'Neptune no tiene clave de firma (no debería pasar: la crea solo al arrancar).'],
    ])}`);

  add('Kit de desarrollo', 'firma', 'Verificar la firma',
    'Por si quieres construir tu propio receptor o probar el de Neptune.',
    `${code(`import crypto from 'node:crypto';

const body = JSON.stringify(payload);               // el cuerpo exacto que envías
const sig = 'sha256=' + crypto.createHmac('sha256', process.env.WHSEC).update(body).digest('hex');

await fetch('http://IP:8080/webhook', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-webhook-signature': sig },
  body,
});`, 'javascript')}
    ${code(`import hmac, hashlib
ok = hmac.compare_digest(
    "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest(),
    request.headers["X-Webhook-Signature"],
)`, 'python')}
    ${note('info', 'Compara en tiempo constante', 'Usa siempre una comparación en tiempo constante (timingSafeEqual / compare_digest), como hace Neptune.')}`);

  add('Kit de desarrollo', 'api', 'API local',
    'El panel usa esta API. Todo salvo /webhook y /health pide sesión.',
    table(['Método y ruta', 'Uso'], [
      ['POST /webhook', 'Recibe los avisos firmados del proveedor.'],
      ['GET /health', 'Estado del servicio: {"ok":true}. Útil para monitorizar.'],
      ['POST /api/login', 'Inicia sesión con la contraseña del panel.'],
      ['GET /api/state', 'Estado completo: ajustes, operaciones, eventos y estadísticas.'],
      ['GET /api/stream', 'El mismo estado en vivo (Server-Sent Events).'],
      ['PUT /api/settings', 'Guarda la estrategia.'],
      ['PUT /api/secrets', 'Guarda las claves de Bitunix.'],
      ['POST /api/secrets/rotate', 'Crea una clave de firma nueva (y con ella un código de conexión nuevo).'],
      ['POST /api/exchange/test', 'Prueba la conexión con Bitunix.'],
      ['POST /api/mode', 'Cambia entre simulación y real (real pide confirm: "ACEPTO").'],
      ['POST /api/trades/:id/close', 'Cierra o cancela una operación.'],
      ['POST /api/test-setup', 'Lanza un setup de prueba (solo simulación).'],
    ]));

  add('Kit de desarrollo', 'estructura', 'Estructura del código',
    'Node 20, sin dependencias. Fácil de leer y de cambiar.',
    `${table(['Archivo', 'Qué hace'], [
      ['src/server.mjs', 'Servidor HTTP: webhook, sesión, API y archivos del panel.'],
      ['src/engine.mjs', 'Motor: filtros, tamaño, orden limit, TPs, break-even y cierres.'],
      ['src/bitunix.mjs', 'Cliente firmado de la API de futuros de Bitunix.'],
      ['src/store.mjs', 'Guardado en JSON con escrituras atómicas.'],
      ['public/', 'El panel: HTML, CSS y JavaScript sin compilar.'],
    ])}
    <p>Los datos viven en el volumen Docker ${kbd('neptune-data')} (${kbd('/data')} dentro del contenedor):</p>
    ${table(['Archivo', 'Contenido'], [
      ['settings.json', 'Tu estrategia y el modo.'],
      ['secrets.json', 'Clave de firma, claves de Bitunix y clave de sesión (permisos 600).'],
      ['trades.json', 'Operaciones: todas las activas y las últimas 500 cerradas.'],
      ['events.json', 'Los últimos 300 eventos del Registro.'],
      ['seen.json', 'Ids de avisos ya recibidos, para no repetirlos.'],
    ])}`);

  // ------------------------------------------------------------------ Operación
  add('Mantenimiento', 'comandos', 'Comandos útiles',
    'Desde tu VPS, en /opt/neptune.',
    code(`cd /opt/neptune
docker compose logs -f                      # ver qué hace Neptune
docker compose restart                      # reiniciar
git pull && docker compose up -d --build    # actualizar a la última versión
grep DASHBOARD_PASSWORD .env                # contraseña inicial del panel
docker compose exec neptune node src/password.mjs reset && docker compose restart   # olvidé la contraseña`, 'bash'));

  add('Mantenimiento', 'copias', 'Copias de seguridad',
    'Tus ajustes y tu historial están en un volumen de Docker.',
    `${code(`# guardar
docker run --rm -v neptune_neptune-data:/data -v "$PWD":/b alpine tar czf /b/neptune-backup.tgz -C /data .
# restaurar (con Neptune parado)
docker compose down
docker run --rm -v neptune_neptune-data:/data -v "$PWD":/b alpine sh -c "cd /data && tar xzf /b/neptune-backup.tgz"
docker compose up -d`, 'bash')}
    ${note('warn', 'La copia contiene tus claves', 'Guárdala en un lugar seguro: incluye secrets.json.')}`);

  add('Mantenimiento', 'seguridad', 'Seguridad',
    'Buenas prácticas para un bot que toca tu dinero.',
    `<ul class="h-list">
      <li><b>Cambia la contraseña</b> desde el avatar › <b>Cambiar contraseña</b> (mínimo 8 caracteres). Al cambiarla se cierra la sesión en los demás navegadores.</li>
      <li>La contraseña inicial es la de ${kbd('DASHBOARD_PASSWORD')} en ${kbd('/opt/neptune/.env')}. Una vez cambiada desde el panel, manda la nueva.</li>
      <li>Con más de 10 intentos de acceso en 15 minutos desde una IP, el login se bloquea para esa IP durante un rato.</li>
      <li>La sesión dura 30 días en ese navegador. Usa <b>Salir</b> en el avatar en equipos compartidos.</li>
      <li>API key de Bitunix <b>sin retiros</b> y limitada a la IP del VPS.</li>
      <li>Para usar HTTPS, pon un proxy delante. Por ejemplo, con Caddy y un dominio que apunte a tu VPS:</li>
    </ul>
    ${code(`neptune.tudominio.com {
  reverse_proxy 127.0.0.1:8080
}`, 'Caddyfile')}
    <p class="h-muted">Con HTTPS, usa en tu proveedor la URL ${kbd('https://neptune.tudominio.com/webhook')}.</p>`);

  // ------------------------------------------------------------------ Problemas
  add('Solución de problemas', 'problemas', 'Problemas frecuentes',
    'El Registro casi siempre dice el motivo. Aquí, qué hacer.',
    `<div class="h-faq">${[
      ['No llega ningún aviso', 'Comprueba que el puerto 8080 está abierto (ufw y firewall del proveedor del VPS), que la URL del webhook en tu proveedor es exactamente la de Conexión y que la Estrategia 3K está marcada. Prueba desde fuera: <code>curl http://IP:8080/health</code>.'],
      ['«No pude llegar a tu Neptune»', 'La Plataforma no alcanza tu VPS: abre el puerto 8080 (ufw y firewall del proveedor del VPS) y comprueba que copiaste el código con el panel abierto por la IP pública.'],
      ['Dejaron de llegar avisos (401)', 'Generaste un código nuevo: el anterior ya no vale. Pégalo otra vez en Kit de Desarrollo.'],
      ['«el setup llegó tarde»', 'El aviso tenía más segundos que <b>Aviso caducado tras</b>. Revisa la hora del VPS (<code>timedatectl</code>) o sube el límite.'],
      ['«el tamaño es menor que el mínimo de Bitunix»', 'Sube el margen por operación o el riesgo %. Cada par tiene un tamaño mínimo.'],
      ['«el precio ya está fuera del setup»', 'Cuando llegó el aviso, el precio ya había pasado el stop o el objetivo. Es normal en mercados muy rápidos.'],
      ['La limit no se llena', 'El precio no volvió a la entrada. Se cancelará al pasar el tiempo configurado. Puedes cancelarla antes desde Inicio.'],
      ['Bitunix rechaza las órdenes', 'Revisa que la API key tiene permiso de futuros, que la IP del VPS está permitida, que la cuenta está en modo one-way y que tienes saldo disponible. <b>Probar conexión</b> te dice si la clave funciona.'],
      ['Olvidé la contraseña del panel', 'Si nunca la cambiaste desde el panel: <code>grep DASHBOARD_PASSWORD /opt/neptune/.env</code>. Si la cambiaste, vuelve a la del .env con <code>cd /opt/neptune && docker compose exec neptune node src/password.mjs reset && docker compose restart</code>.'],
    ].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`);

  add('Solución de problemas', 'glosario', 'Glosario',
    'Términos que verás en Neptune.',
    table(['Término', 'Significado'], [
      ['Setup', 'Una oportunidad de la Estrategia 3K: lado, entrada, stop y objetivo.'],
      ['R', 'Unidad de riesgo: la distancia entre la entrada y el stop. +2R es ganar el doble de lo arriesgado.'],
      ['Grado', 'Calidad del setup según la estrategia: CONF+, CONF, ENTRADA, WATCH.'],
      ['Limit', 'Orden que solo se ejecuta a tu precio o mejor.'],
      ['Reduce-only', 'Orden que solo puede reducir una posición, nunca abrir otra.'],
      ['Break-even', 'Stop en el precio de entrada: si vuelve, sales sin perder (salvo comisiones).'],
      ['Mark price', 'Precio de referencia de Bitunix para stops y liquidaciones.'],
      ['Webhook', 'Aviso HTTP que el proveedor envía a tu Neptune.'],
    ]));

  add('Solución de problemas', 'legal', 'Aviso y licencia',
    'Léelo antes de operar en real.',
    `<p>Neptune es <b>software libre bajo licencia MIT</b>, creado por la comunidad PunkChainer. Es un kit de desarrollo educativo, se ofrece <b>tal cual, sin garantías</b>, y no es un producto oficial del proveedor de setups.</p>
    <p>Tú decides si lo usas en real y eres el único responsable de tus operaciones y de la custodia de tus claves. Los resultados pasados, simulados o reales, no garantizan resultados futuros.</p>`);

  // ------------------------------------------------------------------ render
  const groups = [...new Set(S.map((s) => s.group))];
  const plain = (h) => h.replace(/<[^>]+>/g, ' ').toLowerCase();

  window.NeptuneHelp = {
    html(q = '') {
      const query = q.trim().toLowerCase();
      const hit = (s) => !query || plain(`${s.title} ${s.lead} ${s.body}`).includes(query);
      const shown = S.filter(hit);
      return `
      <div class="page-head"><h1>Ayuda</h1><p>Todo el Kit de desarrollo de Neptune: instalación, conexión, estrategia y API. <span class="mut">${S.length} artículos.</span></p></div>
      <div class="help">
        <aside class="h-toc">
          <div class="h-search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="helpQ" placeholder="Buscar en la ayuda" value="${q.replace(/"/g, '&quot;')}" autocomplete="off" /></div>
          ${groups.map((g) => {
            const items = S.filter((s) => s.group === g && hit(s));
            return items.length ? `<div class="h-tg">${g}</div>${items.map((s) => `<a href="#h-${s.id}" data-h="${s.id}">${s.title}</a>`).join('')}` : '';
          }).join('')}
        </aside>
        <div class="h-body">
          ${shown.length ? groups.map((g) => {
            const items = shown.filter((s) => s.group === g);
            return items.length ? `<div class="h-group">${g}</div>${items.map((s) => `
              <article class="h-art panel" id="h-${s.id}">
                <h2>${s.title}</h2><p class="h-lead">${s.lead}</p>${s.body}
              </article>`).join('')}` : '';
          }).join('') : `<div class="panel empty">No hay resultados para «${q.replace(/</g, '&lt;')}».</div>`}
        </div>
      </div>`;
    },
  };
})();
