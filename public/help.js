// Neptune Client · Centro de ayuda. Plain data + a renderer; app.js shows it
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
  add('Primeros pasos', 'que-es', 'Qué es Neptune Client',
    'Ejecuta en tu propio servidor las señales de Price Action. No opera por su cuenta.',
    `<p>Neptune Client recibe por un webhook firmado las señales de las estrategias (<b>NeptuneX</b>, la <b>Estrategia 3K</b> y cualquier estrategia nueva que llegue con su nombre) y las ejecuta en <b>Bitunix</b>: la entrada, los take profits parciales, el break-even y el cierre.</p>
    <p><b>Neptune no decide nada</b>: solo abre lo que manda Price Action (o lo que abras tú a mano). La estrategia decide. Tú eliges el <b>% de la cuenta</b> por operación, cuántas <b>operaciones a la vez</b>, el <b>apalancamiento</b>, el <b>stop loss</b>, el <b>take profit</b> y el <b>break-even</b>. Cada una puede seguir a la estrategia o usar tu propio %.</p>
    <div class="h-grid3">
      <div class="h-card"><b>Tu VPS, tus claves</b><p>Las claves de Bitunix nunca salen de tu servidor.</p></div>
      <div class="h-card"><b>Simulación primero</b><p>Arranca en papel con precios reales y sin dinero.</p></div>
      <div class="h-card"><b>Avisos</b><p>Un mensaje de Telegram al abrir, cerrar o pasar a break-even.</p></div>
    </div>`);

  add('Primeros pasos', 'instalar', 'Instalación',
    'Un VPS con Ubuntu 22.04 / 24.04 o Debian 12, 1 GB de RAM. Unos 10 minutos.',
    `${code('curl -fsSL https://raw.githubusercontent.com/Punkchainer/neptune/main/install.sh | sudo bash', 'bash')}
    <p>El instalador pone Docker, descarga Neptune Client en ${kbd('/opt/neptune')}, crea una contraseña para el panel y lo arranca en <b>simulación</b>. Al terminar te muestra la dirección del panel y la contraseña.</p>
    ${note('info', 'Abre el puerto', 'Abre el puerto 8080 en el firewall de tu proveedor de VPS para que lleguen las señales.')}
    <p class="h-muted">Sin Docker:</p>
    ${code('git clone https://github.com/Punkchainer/neptune && cd neptune\nDASHBOARD_PASSWORD=tu-clave PORT=8080 node src/boot.mjs', 'bash')}`);

  add('Primeros pasos', 'conectar', 'Conectar las señales',
    'Un código une tu Neptune Client con la Plataforma.',
    steps([
      ['Copia el código', 'En <b>Conexión</b>, copia tu código de conexión (NEP-…). Abre el panel con la IP pública de tu VPS para que el código lleve la dirección correcta.'],
      ['Pégalo en la Plataforma', 'En <b>Configuración › Webhooks › Kit de Desarrollo</b>, pégalo y pulsa Conectar.'],
      ['Prueba', 'En <b>Trading</b>, pulsa <b>Señal de prueba</b> (solo en simulación) y mira cómo entra y se gestiona.'],
    ]));

  add('Primeros pasos', 'real', 'Pasar a real',
    'Cuando la simulación te convenza.',
    `${steps([
      ['Crea la API key en Bitunix', 'Con permiso de futuros y <b>sin permiso de retiro</b>. Si puedes, limítala a la IP de tu VPS. La cuenta debe estar en modo one-way.'],
      ['Guárdala', 'En <b>Conexión › Cuenta de Bitunix</b>, pega la key y el secret y pulsa <b>Probar conexión</b>.'],
      ['Activa el modo real', 'En <b>Conexión › Modo</b>, pulsa <b>Pasar a real</b> y escribe ACEPTO.'],
    ])}
    ${note('warn', 'Dinero real', 'Operar con apalancamiento puede hacerte perder todo el margen. Empieza con un % de la cuenta pequeño.')}`);

  // ------------------------------------------------------------------ Piloto automático
  add('Piloto automático', 'como-opera', 'Cómo sigue a las estrategias',
    'Cada señal es una sola operación, nunca repetida.',
    table(['Señal de la estrategia', 'Qué hace Neptune Client'], [
      ['Entrada', 'Pone una orden <b>limit</b> en el precio de la estrategia (con un 0,1 % de margen para que entre en mercados rápidos), con su stop y, si lo hay, su objetivo final en Bitunix. Si no se llena en 15 minutos, se cancela.'],
      ['TP parcial', 'Los TPs de la estrategia están puestos como órdenes limit reduce-only, cada uno con su % del tamaño. Si la estrategia cobra un TP y el tuyo aún no se llenó, lo cobra a mercado.'],
      ['Break-even', 'Si tu break-even es el de la estrategia o por %, mueve tu stop a <b>tu</b> entrada más un 0,05 % de comisiones. Si el precio ya pasó ese nivel, cierra a mercado.'],
      ['TP1', 'Al cobrar el TP1, si tienes <b>Break-even en TP1</b>, el stop pasa a la entrada (más comisiones): desde ahí la operación ya no puede cerrar en pérdida. Se apaga en Ajustes › Salidas, y con «sin break-even» no se mueve el stop.'],
      ['Cierre', 'Cierra lo que quede a mercado (o cancela la entrada si aún no se llenó).'],
    ]));

  add('Piloto automático', 'lista-negra', 'Lista negra de monedas',
    'Monedas que tu Neptune no abre nunca, venga de la estrategia que venga.',
    `<p>En <b>Ajustes › Señales › Lista negra de monedas</b> escribe las monedas separadas por comas (por ejemplo <b>PEPE, DOGE, WIF</b>) y pulsa <b>Guardar</b>. Da igual si pones ${kbd('PEPE')} o ${kbd('PEPEUSDT')}.</p>
    <p>Desde ese momento, ninguna señal de esas monedas se abre en tu cuenta (NeptuneX, Scalper, 3K o cualquier otra): en el registro verás «está en tu lista negra». Es <b>solo tuya</b>: los demás usuarios siguen recibiendo esas monedas. Las operaciones que ya estaban abiertas siguen hasta cerrarse, y los trades que abras tú a mano no se bloquean. Para volver a operar una moneda, bórrala de la lista y guarda.</p>`);

  add('Piloto automático', 'estrategias', 'Estrategias',
    'Neptune Client reconoce cada estrategia por el nombre que trae la señal.',
    `${table(['Estrategia', 'Cómo opera'], [
      ['NeptuneX', 'La estrategia principal: la IA de NeptuneX busca cada hora entradas de 1H a favor de la estructura de 4H (Smart Money Concepts: FVG, order blocks, liquidez) hasta tener unas 10 vivas. Deja una orden límite en tu cuenta con su stop y sus objetivos; cada hora revisa las que aún no se han llenado y cancela las que dejan de ser válidas.'],
      ['Estrategia 3K', 'Un stop y un objetivo por setup.'],
      ['Nuevas', 'Si llega una señal con un nombre de estrategia que no conoce, la registra como <b>nueva</b> y la sigue con tus mismos ajustes.'],
    ])}
    <p>En <b>Piloto automático › Estrategias</b> eliges cuáles quieres recibir: las tres vienen <b>encendidas</b>. Si apagas una, sus señales nuevas se bloquean en tu cliente y no se abren; las operaciones que ya tenía abiertas siguen hasta cerrarse. Las plazas de <b>operaciones a la vez</b> son una sola bolsa: las que deja libres la estrategia apagada las usan las demás. Ahí ves también cuántas señales envió cada una y cuándo llegó la última. En <b>Trading</b>, el resultado de cada una.</p>`);

  add('Piloto automático', 'oscillator', 'Oscillator',
    'Opera los avisos del Agente Oscillator. Viene apagado: lo enciendes tú.',
    `${steps([
      ['Enciéndelo', 'En <b>Ajustes › Señales › Oscillator</b> activa el interruptor y pulsa <b>Guardar</b>.'],
      ['Elige tu tamaño', 'Tiene su propio tamaño (un % de la cuenta o una cantidad fija en USDT), apalancamiento y máximo de operaciones a la vez. Se propone 1 %, 10x y 3.'],
      ['Mira tus resultados', 'En <b>Resultado por estrategia</b>. Con «De cero» empiezas una prueba nueva solo del Oscillator.'],
    ])}
    <p>Lee 19 monedas cada 15 minutos. Los avisos de impulso alcista y de rebote desde sobreventa abren <b>long</b>; los de rebote desde sobrecompra y giro a la baja abren <b>short</b>. Cada operación lleva su stop (2 veces el movimiento medio de la vela) y un objetivo 1,5 veces más lejos, y se cierra a las 24 horas si no llegó a ninguno.</p>
    ${note('warn', 'No ha demostrado ganar', 'En la prueba con 3 años de datos, estos avisos perdieron de media un 0,14 % por operación, contando comisiones. Empieza en simulación y con poco tamaño.')}
    <p>Al apagarlo no se abren más. Las que ya estaban abiertas siguen con su stop, su objetivo y el cierre a las 24 horas.</p>`);

  add('Piloto automático', 'ajustes', 'Tus ajustes',
    'Lo único que cambias. Valen para las operaciones nuevas.',
    table(['Ajuste', 'Estrategia', 'Tu %'], [
      ['% de la cuenta', '—', 'Margen de cada operación = este % de tu saldo disponible (5 % por defecto).'],
      ['USDT fijo', '—', 'En vez de un %, un margen fijo en USDT en cada operación.'],
      ['Tamaño del Scalper', 'Con 0, el mismo que las demás.', 'El Scalper puede llevar su propio tamaño, tanto en % de la cuenta como en USDT fijo.'],
      ['Operaciones a la vez', '—', 'Cuántas puede haber abiertas, de 1 a 20 (12 por defecto). Las entradas pendientes no ocupan plaza: puede haber otras tantas esperando, y al llegar al máximo de abiertas se cancelan las que esperan. Siempre una sola por par.'],
      ['Máximo NeptuneX y Máximo Scalper', 'Con 0, el que ya tienes en Price Action.', 'Cuántas operaciones de cada uno puede haber a la vez, de 1 a 10. El del Scalper solo se cambia aquí. Cada uno va aparte del otro.'],
      ['Pérdida máxima del día', 'Desactivada (0).', 'En % de la cuenta, en USDT o las dos (cuenta la que llegue antes). Suma lo cerrado hoy (UTC), TPs parciales incluidos y sin comisiones. Al llegar no se abren más señales hasta las 00:00 UTC y se cancelan las entradas que esperan; las abiertas siguen con su stop y su objetivo, y tus operaciones manuales se pueden abrir igual.'],
      ['Apalancamiento', 'El que trae cada señal.', 'Uno fijo para todas.'],
      ['Stop loss', 'El stop exacto de la señal.', 'A este % del precio desde la entrada.'],
      ['Take profit', 'Los TPs parciales y la salida de la estrategia.', 'Un solo objetivo a este % del precio.'],
      ['Break-even', 'Cuando la estrategia mueve su stop a BE.', 'Cuando el precio avanza este % o la estrategia mueve su stop a BE, lo que llegue antes. O sin break-even.'],
    ]));

  add('Piloto automático', 'mejoras', 'Mejoras del entrenamiento',
    'Informes de lo que encuentra el entrenamiento de una estrategia. Tú aceptas o no.',
    `<p>Cuando el entrenamiento encuentra una mejora, el informe aparece en <b>Unified Trading</b> y queda en <b>Ajustes › Señales › Mejoras del entrenamiento</b>. Nada cambia hasta que lo aceptas, y puedes deshacerlo cuando quieras. Vale para los trades nuevos: los abiertos no cambian.</p>
    <p>Con la mejora del <b>Scalper</b>, sus trades terminan en tu objetivo (+1,5 %) o en tu stop: el break-even, los cambios de stop y el cierre que manda la estrategia ya no los tocan.</p>`);

  add('Piloto automático', 'salidas-estrategia', 'Salidas por estrategia',
    'Un stop, un take profit y un break-even distintos para cada estrategia.',
    `<p>En <b>Ajustes › Señales › Salidas por estrategia</b> cada estrategia empieza en <b>Generales</b>: usa el stop, el take profit y el break-even de «Salidas generales». Si eliges <b>Propias</b>, esa estrategia pasa a tener los suyos, y cada uno puede ser el de la estrategia o tu %.</p>
    <p>Por ejemplo: el Scalper con el <b>stop de la estrategia</b> y un <b>take profit del 1,5 %</b>, y NeptuneX con el stop y los TPs parciales de la estrategia. Pulsa <b>Guardar</b> al terminar.</p>
    <p>Los % son del <b>precio</b>, sin contar el apalancamiento: un 1,5 % a 20x es un 30 % del margen. Vale para las operaciones nuevas; las que ya están abiertas siguen con lo que tenían. Las operaciones manuales usan siempre las generales, y <b>Break-even en TP1</b> es común a todas.</p>`);

  add('Piloto automático', 'pruebas', 'Empezar de cero y comparar pruebas',
    'Pon los resultados a cero, cambia los ajustes y compara qué configuración va mejor.',
    `${steps([
      ['Empieza de cero', 'En <b>Unified Trading › Rendimiento</b> pulsa <b>Empezar de cero</b> para todas las estrategias, o <b>De cero</b> en la fila de una sola. En simulación, si empiezas todo de cero, también eliges el saldo.'],
      ['Cambia los ajustes', 'Pon la configuración que quieres probar en <b>Ajustes › Señales</b> y déjala trabajar sin tocarla.'],
      ['Compara', 'Al empezar de cero otra vez, la prueba que termina se guarda en <b>Historial › Pruebas guardadas</b> con sus fechas, ajustes, operaciones, acierto y resultado.'],
    ])}
    <p>No se borra ninguna operación. Las que estaban abiertas al empezar siguen con su stop y su objetivo, pero no cuentan en la prueba nueva, porque se abrieron con los ajustes de antes. En simulación, su resultado sí se suma al saldo. Tu <b>pérdida máxima del día</b> sigue contando todo lo de hoy.</p>
    <p>La <b>simulación</b> y el <b>modo real</b> llevan resultados separados: ves los del modo que tienes puesto.</p>
    ${note('info', 'Cuántas operaciones hacen falta', 'Con menos de 50 operaciones cerradas el resultado depende mucho de la suerte. Compara mejor el <b>ROI</b> (resultado sobre el margen usado) que los USDT si cambiaste el tamaño, y recuerda que dos pruebas en fechas distintas vivieron mercados distintos.')}`);

  add('Piloto automático', 'seguridad-fija', 'Límites de seguridad',
    'Fijos para todos: no se pueden desactivar.',
    table(['Límite', 'Valor'], [
      ['Una operación por par', 'nunca dos a la vez en el mismo par'],
      ['Deslizamiento máximo en la entrada', '0,1 % sobre el precio de la estrategia'],
      ['Entrada sin llenar', 'se cancela a los 15 minutos'],
      ['Señal caducada', 'más de 180 segundos'],
      ['Margen', 'aislado'],
    ]));

  // ------------------------------------------------------------------ Asistente
  add('Asistente', 'llm', 'Conectar un LLM',
    'Cualquier API compatible con OpenAI.',
    `${table(['Proveedor', 'URL base', 'Modelo de ejemplo'], [
      ['OpenAI', kbd('https://api.openai.com/v1'), kbd('gpt-4o-mini')],
      ['OpenRouter', kbd('https://openrouter.ai/api/v1'), kbd('anthropic/claude-3.5-haiku')],
      ['Ollama (local)', kbd('http://IP:11434/v1'), kbd('llama3.1')],
      ['vLLM / SGLang', kbd('http://IP:8000/v1'), 'el que sirvas'],
    ])}
    <p>En <b>Asistente › Conexión del LLM</b> pon la URL, el modelo y la API key (opcional en modelos locales) y pulsa <b>Probar</b>.</p>
    ${note('info', 'No opera solo', 'El asistente recibe tus ajustes, tus operaciones y el registro para responder. Por su cuenta nunca abre, cierra ni cambia nada. Si escribes una operación ("abre SOL long", "cierra BTC"), te enseña los números y solo se envía cuando pulsas Confirmar. La key solo se guarda en tu servidor.')}`);

  // ------------------------------------------------------------------ Operar
  add('Operar', 'manual', 'Operaciones manuales',
    'Además de las señales de Price Action, puedes abrir una operación tú mismo.',
    `<p>Neptune Client no opera por su cuenta: todo lo que abre viene de una señal de Price Action o de ti. Para abrir una a mano tienes dos caminos:</p>
    ${steps([
      ['Botón «Operación manual»', 'En Unified Trading (arriba a la derecha) o en el menú lateral. Escribe el par (BTC, SOL…), elige <b>Long</b> o <b>Short</b> y pulsa <b>Ver la operación</b>: verás la entrada, la cantidad, el margen, el stop y el objetivo con los precios reales. Nada se envía hasta que pulsas <b>Abrir</b>.'],
      ['Escribiéndola en el chat', `En Asistente escribe por ejemplo ${kbd('abre SOL long')}, ${kbd('short ETH')}, ${kbd('compra BTC')} o ${kbd('cierra BTC')}. El chat responde con los números reales y botones <b>Confirmar</b> / <b>Cancelar</b>.`],
    ])}
    ${table(['Qué usa', 'De dónde sale'], [
      ['Tamaño', 'Tu % de la cuenta (Ajustes › Señales).'],
      ['Apalancamiento', 'Tu apalancamiento fijo.'],
      ['Stop y objetivo', 'Tus % de stop y take profit (no hay estrategia de la que tomarlos).'],
      ['Break-even', 'Tu regla de break-even por %.'],
      ['Límites', 'Los mismos que las señales: máximo de operaciones a la vez y una por par.'],
    ])}
    ${note('warn', 'Modo real', 'En modo real la orden va a tu cuenta de Bitunix. La ventana y el chat lo indican en rojo como REAL antes de confirmar.')}
    <p>Las operaciones manuales aparecen como estrategia <b>Manual</b> y se pueden abrir aunque el seguimiento de señales esté en pausa.</p>`);

  // ------------------------------------------------------------------ Avisos
  add('Avisos', 'telegram', 'Avisos por Telegram',
    'Un mensaje en tu Telegram cuando se abre, se cierra o pasa a break-even una operación.',
    `<p>Neptune Client te escribe con <b>tu propio bot de Telegram</b>: el mensaje sale de tu servidor directamente a Telegram, sin pasar por nadie más.</p>
    ${steps([
      ['Crea el bot', `En Telegram abre ${kbd('@BotFather')}, envía ${kbd('/newbot')}, ponle un nombre y un usuario que termine en <i>bot</i>. BotFather te da el <b>token</b>, algo como ${kbd('123456789:AAH…')}.`],
      ['Escríbele a tu bot', `Abre tu bot nuevo y pulsa <b>Iniciar</b> (o envíale cualquier mensaje). Un bot no puede escribirte hasta que tú le hablas primero.`],
      ['Consigue tu chat ID', `Escribe a ${kbd('@userinfobot')} y te contesta con tu <b>Id</b> (un número). Otra forma: abre ${kbd('https://api.telegram.org/bot<TOKEN>/getUpdates')} en el navegador después del paso 2 y busca ${kbd('"chat":{"id":')}.`],
      ['Pégalos en Neptune', 'Ajustes › <b>Avisos</b>: pega el token y el chat ID, pulsa <b>Guardar</b> y luego <b>Enviar prueba</b>. Si te llega el mensaje, ya está.'],
      ['Elige qué avisar', 'Operación abierta, operación cerrada (con el resultado), break-even y, si quieres, cada take profit parcial.'],
    ])}
    ${table(['Aviso', 'Cuándo llega'], [
      ['🟢 Operación abierta', 'Cuando la entrada se ejecuta (no al poner la orden), con la entrada, la cantidad, el apalancamiento, el stop y los objetivos.'],
      ['✅ / 🔴 Operación cerrada', 'Al cerrarse por stop, objetivo, la estrategia o a mano, con el resultado en USDT.'],
      ['🛡 Break-even', 'Cuando el stop pasa a tu entrada: desde ahí la operación ya no puede perder.'],
      ['🎯 Take profit', 'Cada TP parcial cobrado (apagado por defecto).'],
    ])}
    ${note('info', 'Grupos y canales', 'Para recibirlos en un grupo, añade el bot al grupo y usa el ID del grupo (empieza por -100…). En un canal, haz al bot administrador y usa @nombredelcanal.')}
    ${note('warn', 'El token es secreto', 'Quien tenga el token puede escribir como tu bot. Se guarda solo en tu servidor y el panel no lo vuelve a mostrar. Si se filtra, en @BotFather usa /revoke.')}`);

  // ------------------------------------------------------------------ Para desarrolladores
  add('Para desarrolladores', 'senal', 'Formato de la señal',
    'Lo que acepta POST /webhook, firmado con HMAC-SHA256.',
    `${code(`{
  "id": "evento-unico",          // para no procesarlo dos veces
  "event": "threek",
  "data": {
    "kind": "open",              // open | tp | be | close
    "strategy": "neptunex",      // neptunex | 3k | el nombre de una nueva
    "setupId": "nx-BTCUSDT-1765",
    "symbol": "BTCUSDT",
    "side": "LONG",
    "entry": 97000,
    "sl": 95500,
    "leverage": 10,
    "tps": [{ "n": 1, "price": 98500, "share": 50 }, { "n": 2, "price": 101000, "share": 25 }]
  }
}`, 'json')}
    <p>${kbd('share')} es el % del tamaño inicial que cierra cada TP. Si los TPs suman 100 %, el último es el objetivo final; si no, el resto lo cierra la estrategia con ${kbd('kind: "close"')}. Los avisos ${kbd('tp')} (${kbd('n')}), ${kbd('be')} y ${kbd('close')} se emparejan por ${kbd('setupId')} o, si no viene, por par y lado.</p>
    ${code(`const body = JSON.stringify(payload);
const sig = 'sha256=' + crypto.createHmac('sha256', process.env.WHSEC).update(body).digest('hex');
await fetch('http://IP:8080/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-webhook-signature': sig }, body });`, 'javascript')}`);

  // ------------------------------------------------------------------ Mantenimiento
  add('Mantenimiento', 'actualizar', 'Actualizar',
    'Desde la 2.2.0 Neptune se actualiza solo: cada 15 minutos mira si hay versión nueva y la instala cuando no hay ninguna operación abriéndose. Está siempre activa. Tus ajustes, claves y operaciones se conservan. Para pasar a la 2.2.0 desde una versión anterior, una sola vez:',
    code(`cd /opt/neptune && git pull && docker compose up -d --build`, 'bash'));

  add('Mantenimiento', 'comandos', 'Comandos útiles',
    'Desde tu VPS, en /opt/neptune.',
    code(`cd /opt/neptune
docker compose logs -f                      # ver qué hace Neptune Client
docker compose restart                      # reiniciar
grep DASHBOARD_PASSWORD .env                # contraseña inicial del panel
docker compose exec neptune node src/password.mjs reset && docker compose restart   # olvidé la contraseña`, 'bash'));

  add('Mantenimiento', 'seguridad', 'Seguridad',
    'Buenas prácticas para un bot que toca tu dinero.',
    `<ul class="h-list">
      <li><b>Cambia la contraseña</b> desde el avatar › <b>Cambiar contraseña</b>.</li>
      <li>API key de Bitunix <b>sin retiros</b> y limitada a la IP del VPS.</li>
      <li>Con más de 10 intentos de acceso en 15 minutos desde una IP, el login se bloquea un rato.</li>
      <li>Para HTTPS, pon un proxy delante (por ejemplo Caddy con ${kbd('reverse_proxy 127.0.0.1:8080')}).</li>
    </ul>`);

  // ------------------------------------------------------------------ Problemas
  add('Solución de problemas', 'problemas', 'Problemas frecuentes',
    'El Registro casi siempre dice el motivo.',
    `<div class="h-faq">${[
      ['No llega ninguna señal', 'Comprueba que el puerto 8080 está abierto (ufw y firewall del proveedor) y que pegaste el código en la Plataforma. Prueba desde fuera: <code>curl http://IP:8080/health</code>.'],
      ['Dejaron de llegar señales (401)', 'Generaste un código nuevo: pégalo otra vez en la Plataforma.'],
      ['«la señal llegó tarde»', 'Llegó con más de 180 s. Revisa la hora del VPS (<code>timedatectl</code>).'],
      ['«el tamaño es menor que el mínimo de Bitunix»', 'Sube el % de la cuenta. Cada par tiene un tamaño mínimo.'],
      ['«el precio ya está fuera de la operación»', 'Cuando llegó la señal, el precio ya había pasado el stop o el objetivo.'],
      ['La entrada no se llena', 'El precio se fue más de un 0,1 % del de la estrategia. Se cancela a los 15 minutos.'],
      ['Bitunix rechaza las órdenes', 'Revisa el permiso de futuros, la IP permitida, el modo one-way y el saldo. <b>Probar conexión</b> te dice si la key funciona.'],
      ['El asistente no responde', 'Pulsa <b>Probar</b> en Asistente: revisa la URL base (acaba en /v1), el modelo y la key.'],
    ].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`);

  add('Solución de problemas', 'glosario', 'Glosario',
    'Términos que verás en Neptune Client.',
    table(['Término', 'Significado'], [
      ['Señal', 'Un aviso de una estrategia: entrada, TP, break-even o cierre.'],
      ['Piloto automático', 'La estrategia decide entradas y salidas; tú solo el tamaño y tus ajustes.'],
      ['Trailing', 'Stop que sigue al precio para dejar correr la ganancia.'],
      ['Break-even', 'Stop en el precio de entrada: si vuelve, sales sin perder (salvo comisiones).'],
      ['Limit', 'Orden que solo se ejecuta a tu precio o mejor.'],
      ['Reduce-only', 'Orden que solo puede reducir una posición.'],
    ]));

  add('Solución de problemas', 'legal', 'Aviso y licencia',
    'Léelo antes de operar en real.',
    `<p>Neptune Client es <b>software libre bajo licencia MIT</b>, creado por la comunidad PunkChainer, y se ofrece <b>tal cual, sin garantías</b>. No es un producto oficial de la Plataforma.</p>
    <p>Tú decides si lo usas en real y eres el único responsable de tus operaciones y de tus claves. Los resultados pasados no garantizan resultados futuros.</p>`);

  // ------------------------------------------------------------------ render
  const groups = [...new Set(S.map((s) => s.group))];
  const plain = (h) => h.replace(/<[^>]+>/g, ' ').toLowerCase();

  window.NeptuneHelp = {
    html(q = '') {
      const query = q.trim().toLowerCase();
      const hit = (s) => !query || plain(`${s.title} ${s.lead} ${s.body}`).includes(query);
      const shown = S.filter(hit);
      return `
      <div class="page-head"><h1>Ayuda</h1><p>Todo Neptune Client: instalación, conexión, señales, operaciones manuales, avisos y asistente. <span class="mut">${S.length} artículos.</span></p></div>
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
