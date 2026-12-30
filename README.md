# Neptune Client

**Neptune Client** es un cliente **open source** (MIT) que ejecuta las señales de **Price Action**. No opera por su cuenta: solo abre lo que manda Price Action o lo que abres tú a mano. Corre en tu propio servidor, recibe por un webhook firmado las señales de las estrategias (**NeptuneX**, la **Estrategia 3K** y cualquier estrategia nueva que llegue con su nombre) y las ejecuta en **Bitunix**: entrada, take profits parciales, break-even y cierre. Arranca en **simulación**: opera en papel con precios reales y sin dinero hasta que tú decidas lo contrario.

> Proyecto de la comunidad PunkChainer. **No es un producto oficial de la Plataforma.** Es software educativo y se ofrece tal cual, sin garantías: tú decides si lo usas en real y eres el único responsable de tus operaciones y de tus claves. Operar con apalancamiento puede hacerte perder todo el margen. Empieza siempre en simulación.

**Índice**

- [Qué hace](#qué-hace)
- [Instalación paso a paso](#instalación-paso-a-paso)
  - [Qué necesitas](#qué-necesitas)
  - [Paso 1 · Consigue un VPS](#paso-1--consigue-un-vps)
  - [Paso 2 · Entra a tu VPS por SSH](#paso-2--entra-a-tu-vps-por-ssh)
  - [Paso 3 · Instala Neptune](#paso-3--instala-neptune)
  - [Paso 4 · Abre el puerto en el firewall del proveedor](#paso-4--abre-el-puerto-en-el-firewall-del-proveedor)
  - [Paso 5 · Entra al panel](#paso-5--entra-al-panel)
  - [Paso 6 · Conecta la Plataforma](#paso-6--conecta-la-plataforma)
  - [Paso 7 · Configura el piloto automático y prueba](#paso-7--configura-el-piloto-automático-y-prueba)
- [Pasar a modo real (Bitunix)](#pasar-a-modo-real-bitunix)
- [Mantenimiento](#mantenimiento)
- [HTTPS con tu dominio (opcional)](#https-con-tu-dominio-opcional)
- [Solución de problemas](#solución-de-problemas)
- [Instalación manual](#instalación-manual)
- [Para desarrolladores](#para-desarrolladores)
- [Licencia](#licencia)

---

## Qué hace

- **Piloto automático.** La estrategia decide cada entrada y cada salida. Tú eliges el **% de la cuenta** por operación, cuántas **operaciones abiertas a la vez** (1–20, 12 por defecto; las entradas pendientes van aparte, hasta otras tantas), el **apalancamiento**, el **stop loss**, el **take profit** y el **break-even**. Cada una puede seguir a la estrategia o usar tu propio %.
- **Varias estrategias.** NeptuneX, la estrategia principal (TPs parciales y break-even), la Estrategia 3K y las nuevas: si llega una señal con un nombre de estrategia que no conoce, la registra y la sigue con tus ajustes.
- **Solo acepta señales firmadas.** Cada aviso se comprueba con una clave HMAC-SHA256 que Neptune Client crea solo.
- **Una operación por señal, nunca repetida.** Entrada limit al precio de la estrategia (con un 0,1 % de margen como máximo), con su stop y su objetivo en Bitunix. Se cancela si no se llena en 15 minutos o si la estrategia cierra antes.
- **TP1:** al cobrar el TP1 el stop pasa a break-even (**Break-even en TP1**, se apaga en Ajustes › Salidas; con «sin break-even» el stop no se mueve). Desde la 2.6.2 ya no se dobla la posición en TP1.
- **Mejoras del entrenamiento (2.17.0):** el informe de cada mejora llega al panel y tú decides si la aceptas; se puede deshacer.
- **Salidas por estrategia (2.16.0):** cada estrategia puede tener su propio stop, take profit y break-even (Ajustes › Señales › Salidas por estrategia); si no, usa los generales.
- **Sigue cada paso de la estrategia:** TPs parciales, break-even (tu stop pasa a tu entrada más comisiones) y cierre.
- **Límites fijos de seguridad:** una operación por par y señales caducadas a los 180 s.
- **Pérdida máxima del día (2.20.0, opcional):** en % de la cuenta, en USDT o las dos; desactivada por defecto. Al llegar no se abren más señales hasta las 00:00 UTC; las operaciones abiertas siguen con su stop y su objetivo.
- **Panel web estilo NeptuneX Unified Trading:** saldo y P&L, rendimiento y curva, operaciones abiertas, actividad en vivo, resultado por estrategia e historial.
- **Pruebas:** «Empezar de cero» pone los resultados a cero (todos o los de una estrategia) sin borrar operaciones, y guarda la prueba anterior con sus ajustes para compararla. Simulación y real van separadas.
- **Operaciones manuales:** un ticket con el par, Long/Short y todos los valores calculados con precios reales (entrada, cantidad, margen, stop, objetivo, break-even, pérdida al stop, ganancia al objetivo y ratio) antes de confirmar.
- **Opera desde el chat:** escribe «abre SOL long», «short ETH» o «cierra BTC»; el chat enseña los números reales y solo envía la orden cuando pulsas Confirmar.
- **Avisos por Telegram:** con tu propio bot, al abrir, cerrar, pasar a break-even y (opcional) en cada TP. La guía está en Ayuda › Avisos por Telegram.
- **Gráficas por operación:** mini gráfico de 48 h en cada posición y un detalle con el gráfico, los niveles y la escalera de objetivos.
- **Asistente:** conecta cualquier LLM compatible con OpenAI (OpenAI, OpenRouter, Ollama, vLLM, SGLang), con razonamiento en vivo («Thinking») y varias conversaciones. Por su cuenta nunca abre ni cierra nada.

---

## Instalación paso a paso

### Qué necesitas

| | |
|---|---|
| **Un VPS** | Ubuntu 22.04 / 24.04 o Debian 12, con **1 GB de RAM** y 1 CPU. Cualquier proveedor sirve. |
| **Acceso root** | El usuario `root` o un usuario con `sudo`. |
| **Plan Plus o Pro en la Plataforma** | Las señales solo llegan a cuentas con plan. |
| **Cuenta de Bitunix** | Solo para el modo real, y debe estar registrada con el enlace de referido de PunkChainer. Para simular no hace falta. |

Tiempo estimado: **10 minutos**.

### Paso 1 · Consigue un VPS

Contrata un VPS con **Ubuntu 24.04** en el proveedor que prefieras. Al crearlo te darán:

- la **IP pública** del servidor (por ejemplo `203.0.113.25`);
- el usuario (normalmente `root`) y una contraseña o una clave SSH.

> Neptune necesita estar encendido siempre para recibir los setups: por eso va en un VPS y no en tu ordenador.

### Paso 2 · Entra a tu VPS por SSH

Abre una terminal:

- **Windows:** abre **PowerShell** (menú Inicio › escribe «PowerShell»).
- **macOS:** abre **Terminal** (Aplicaciones › Utilidades).
- **Linux:** abre tu terminal.

Y conéctate, cambiando la IP por la tuya:

```bash
ssh root@203.0.113.25
```

La primera vez te preguntará si confías en el servidor: escribe `yes` y pulsa Enter. Después escribe la contraseña (no se ve mientras la escribes; es normal).

> **Consejo de seguridad:** si tu proveedor te dio una contraseña, cámbiala nada más entrar con `passwd`.

### Paso 3 · Instala Neptune

Dentro del VPS, copia y pega este único comando:

```bash
curl -fsSL https://raw.githubusercontent.com/Punkchainer/neptune/main/install.sh | sudo bash
```

El instalador hace todo solo:

1. instala **Docker** si no está;
2. descarga Neptune en `/opt/neptune`;
3. genera una **contraseña del panel** y la guarda en `/opt/neptune/.env`;
4. arranca Neptune (se vuelve a encender solo si el VPS se reinicia);
5. abre el puerto **8080** en el firewall `ufw` si lo tienes activo;
6. te muestra la dirección del panel y la contraseña.

Al terminar verás algo así:

```
  Listo. Neptune está en marcha (modo SIMULACIÓN).

  Panel:       http://203.0.113.25:8080
  Contraseña:  Xq7vR2mK9pLs4TbN
```

**Apunta la contraseña.** Si la pierdes: `grep DASHBOARD_PASSWORD /opt/neptune/.env`.

<details>
<summary>¿Quieres usar otro puerto?</summary>

```bash
curl -fsSL https://raw.githubusercontent.com/Punkchainer/neptune/main/install.sh | sudo PORT=9000 bash
```

Usa el 80, el 443 o uno a partir del 1024.
</details>

### Paso 4 · Abre el puerto en el firewall del proveedor

Muchos proveedores (Hetzner, AWS, Oracle Cloud, Google Cloud, Vultr…) tienen un **firewall propio en su panel web**, aparte del de Ubuntu. Si es tu caso, entra al panel de tu proveedor y permite la entrada de **TCP en el puerto 8080** (o el que hayas elegido).

Para comprobarlo, desde **tu ordenador** (no desde el VPS):

```bash
curl http://203.0.113.25:8080/health
```

Si responde `{"ok":true}`, el puerto está abierto. Si se queda colgado, el firewall del proveedor lo está bloqueando.

### Paso 5 · Entra al panel

Abre en tu navegador `http://IP-DE-TU-VPS:8080` y escribe la contraseña.

> **Usa siempre la IP pública** para entrar (no `localhost` ni un túnel SSH): el código de conexión del paso siguiente usa la dirección con la que abres el panel.

Lo primero, cambia la contraseña: avatar (abajo a la izquierda) › **Cambiar contraseña**.

### Paso 6 · Conecta la Plataforma

1. En Neptune, ve a **Conexión** y pulsa **Copiar** en el **código de conexión** (empieza por `NEP-`).
2. En la Plataforma, ve a **Configuración › Webhooks** y pulsa **Kit de Desarrollo**.
3. Pega el código y pulsa **Conectar**.

La Plataforma envía un aviso de prueba y, en unos segundos, Neptune pasa a **Conectada**. Desde ese momento las señales de las estrategias llegan solas.

> El código lleva la dirección de tu Neptune y su clave de firma. **No lo compartas.** Si lo has compartido, pulsa **Generar uno nuevo** en Conexión y vuelve a conectarlo.

### Paso 7 · Configura el piloto automático y prueba

1. En **Piloto automático** elige el % de la cuenta, el apalancamiento, el stop, el take profit y el break-even (cada uno: el de la estrategia o tu %). Pulsa **Guardar**.
2. En **Trading** pulsa **Señal de prueba**: verás una operación simulada de NeptuneX en BTC, con sus TPs parciales.
3. Deja Neptune Client en simulación unos días y mira cómo se comporta con señales reales.
4. Opcional: en **Asistente** conecta tu LLM y pregúntale por tus operaciones.

Toda la configuración está explicada en **Ayuda**, dentro del panel.

---

## Pasar a modo real (Bitunix)

1. En Bitunix, ve a **API** y crea una clave con permiso de **futuros / trading**.
   - **No** actives el permiso de **retiro**. Neptune nunca lo necesita.
   - Si puedes, limita la clave a la **IP de tu VPS**.
2. Pon tu cuenta de futuros en **modo one-way** (posición única).
3. En Neptune › **Conexión**, pega la API key y el secret, pulsa **Guardar** y después **Probar conexión**: verás tu saldo disponible.
4. Pulsa **Pasar a real** y escribe `ACEPTO`.

El modo real es solo para cuentas de Bitunix registradas con el enlace de referido de PunkChainer. Al pasar a real, Neptune lee el UID de la cuenta de tus claves y lo verifica con la Plataforma (y luego cada 12 h). Si no es referida, verás el aviso y el enlace para registrarte. La simulación es libre.

La verificación tiene que salir de la misma IP que el webhook conectado a la Plataforma. Si cambias de VPS o de IP, genera un código nuevo en **Conexión** y vuelve a conectarlo.

Las operaciones que ya estaban abiertas siguen en el modo en que se abrieron. Empieza con poco margen.

---

## Mantenimiento

Todos los comandos se ejecutan en el VPS:

```bash
cd /opt/neptune

docker compose logs -f                      # ver qué hace Neptune (Ctrl+C para salir)
docker compose restart                      # reiniciar
docker compose ps                           # comprobar que está en marcha
```

### Actualizar a la última versión

Desde la **2.2.0 Neptune se actualiza solo**. Cada 15 minutos, y también cuando la Plataforma avisa por el webhook de que hay versión nueva, mira en GitHub. Si la hay, la descarga, comprueba cada archivo y se reinicia en cuanto no hay ninguna operación abriéndose. Tus ajustes, claves y operaciones se conservan. Si la versión nueva no arranca, vuelve sola a la anterior. Está siempre activa, para que todos los clientes tengan los arreglos a la vez.

Para pasar a la 2.2.0 desde una versión anterior (una sola vez), o si algún día cambian el `Dockerfile` o el `docker-compose.yml`:

```bash
cd /opt/neptune && git pull && docker compose up -d --build
```

O vuelve a ejecutar el instalador: detecta la instalación y la actualiza.

### Copias de seguridad

Tus datos viven en el volumen Docker `neptune_neptune-data`.

```bash
# guardar una copia en /opt/neptune/neptune-backup.tgz
cd /opt/neptune
docker run --rm -v neptune_neptune-data:/data -v "$PWD":/b alpine tar czf /b/neptune-backup.tgz -C /data .

# restaurarla
docker compose down
docker run --rm -v neptune_neptune-data:/data -v "$PWD":/b alpine sh -c "cd /data && tar xzf /b/neptune-backup.tgz"
docker compose up -d
```

La copia contiene tus claves: guárdala en un lugar seguro.

### Olvidé la contraseña del panel

```bash
cd /opt/neptune
grep DASHBOARD_PASSWORD .env      # la contraseña inicial
```

Si la cambiaste desde el panel y no la recuerdas, vuelve a la del `.env`:

```bash
docker compose exec neptune node src/password.mjs reset && docker compose restart
```

### Desinstalar

```bash
cd /opt/neptune && docker compose down -v    # -v borra también tus datos
sudo rm -rf /opt/neptune
```

---

## HTTPS con tu dominio (opcional)

Si tienes un dominio, puedes poner Neptune detrás de HTTPS con [Caddy](https://caddyserver.com):

1. Crea un registro DNS `A` (por ejemplo `neptune.tudominio.com`) apuntando a la IP de tu VPS.
2. Instala Caddy y abre los puertos 80 y 443:

   ```bash
   sudo apt install -y caddy
   sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
   ```

3. Edita `/etc/caddy/Caddyfile` y deja solo esto:

   ```
   neptune.tudominio.com {
     reverse_proxy 127.0.0.1:8080
   }
   ```

4. `sudo systemctl reload caddy`
5. Entra por `https://neptune.tudominio.com`, copia el código de conexión de nuevo y vuelve a pulsar **Kit de Desarrollo** en la Plataforma: así los avisos llegarán por HTTPS.

---

## Solución de problemas

| Problema | Qué hacer |
|---|---|
| **«No pude llegar a tu Neptune»** al conectar | El puerto no está abierto: revisa el [paso 4](#paso-4--abre-el-puerto-en-el-firewall-del-proveedor). Comprueba también que copiaste el código con el panel abierto por la IP pública. |
| **El panel no carga** | `cd /opt/neptune && docker compose ps` debe mostrar `neptune` en marcha. Si no, `docker compose logs` dice por qué. |
| **Dejaron de llegar setups** | Si pulsaste **Generar uno nuevo**, el código anterior ya no vale: vuelve a conectarlo. Mira también **Registro** en el panel. |
| **«El setup llegó tarde»** | Revisa la hora del VPS con `timedatectl` o sube **Aviso caducado tras** en Estrategia. |
| **«El tamaño es menor que el mínimo de Bitunix»** | Sube el margen por operación o el riesgo %. |
| **Bitunix rechaza las órdenes** | Comprueba permiso de futuros, la IP permitida en la API key, el modo one-way y tu saldo. **Probar conexión** te dice si la clave funciona. |
| **`docker: command not found`** | El instalador no pudo instalar Docker. Instálalo con `curl -fsSL https://get.docker.com \| sudo sh` y repite el paso 3. |

---

## Instalación manual

### Con Docker

```bash
git clone https://github.com/Punkchainer/neptune /opt/neptune
cd /opt/neptune
cp .env.example .env        # y cambia DASHBOARD_PASSWORD
docker compose up -d --build
```

### Sin Docker

Necesitas **Node 20 o superior**. Neptune no tiene dependencias.

```bash
git clone https://github.com/Punkchainer/neptune && cd neptune
DASHBOARD_PASSWORD=tu-clave PORT=8080 DATA_DIR=./data node src/boot.mjs
```

Para dejarlo siempre encendido, usa `systemd` o `pm2`. Con `NEPTUNE_SUPERVISED=1` se reinicia solo al actualizarse (systemd o pm2 lo vuelven a arrancar); sin él, descarga la versión nueva y te pide reiniciar.

---

## Para desarrolladores

### Estructura

| Archivo | Qué hace |
|---|---|
| `src/boot.mjs` | Arranque: ejecuta la última versión descargada por la actualización automática y vuelve a la anterior si no arranca. |
| `src/server.mjs` | Servidor HTTP: webhook, sesión, API y archivos del panel. |
| `src/update.mjs` | Actualización automática desde GitHub (cada 15 min o con el aviso `client_update`). |
| `src/engine.mjs` | Piloto automático: estrategias, tamaño, orden limit, TPs, break-even y cierres. |
| `src/llm.mjs` | Asistente: cualquier API de chat compatible con OpenAI, con el contexto del cliente. Solo lectura. |
| `src/bitunix.mjs` | Cliente firmado de la API de futuros de Bitunix. |
| `src/results.mjs` | «Empezar de cero»: desde cuándo cuentan los resultados y las pruebas guardadas. |
| `src/store.mjs` | Guardado en JSON con escrituras atómicas (`DATA_DIR`). |
| `src/password.mjs` | Recuperar la contraseña del panel. |
| `public/` | El panel: HTML, CSS y JavaScript sin compilar, con el centro de ayuda (`help.js`). |

### Formato del webhook

La Plataforma envía `POST /webhook` con JSON y estas cabeceras:

- `X-Webhook-Signature: sha256=<HMAC-SHA256 del cuerpo exacto con la clave de firma>`
- `X-Webhook-Event: threek`

```json
{
  "event": "threek",
  "id": "evt_…",
  "text": "NeptuneX · nueva entrada LONG en BTCUSDT…",
  "data": {
    "kind": "open",
    "strategy": "neptunex",
    "setupId": "nx-BTCUSDT-1765190000000",
    "symbol": "BTCUSDT",
    "side": "LONG",
    "entry": 97000,
    "sl": 95500,
    "leverage": 10,
    "tps": [
      { "n": 1, "price": 98500, "share": 50 },
      { "n": 2, "price": 101000, "share": 25 }
    ]
  }
}
```

- `kind`: `open`, `tp` (con `n`), `be` o `close`. El formato antiguo de la Estrategia 3K (`status: "open"` / `"closed"`, `pair`, `tp`) también vale.
- `strategy`: `neptunex` (NeptuneX; antes `bigcap`), `3k` o el nombre de una estrategia nueva. Sin él, se deduce del formato.
- `expiresAt` (apertura, opcional, 2.5.0): hasta cuándo (ms) puede esperar su orden límite de entrada, como mucho 48 h; sin él, 15 minutos. Una señal `close` con `cancelled: true` cancela la orden límite aún no llenada.
- `share`: el % del tamaño inicial que cierra cada TP. Si los TPs suman 100 %, el último es el objetivo final; si no, el resto lo cierra la estrategia con `close`.
- Los avisos `tp`, `be` y `close` se emparejan por `setupId` o, si no viene, por par y lado. Los avisos con un `id` ya recibido se ignoran.

Aviso de versión nueva: `"event": "client_update"` (o `data.kind: "client_update"`), firmado igual. Solo hace que Neptune mire GitHub en ese momento: lo que se instala sale siempre del repositorio oficial.

Respuestas: `200` aceptado · `400` formato no reconocido · `401` firma inválida · `413` cuerpo de más de 64 KB.

### Código de conexión

`NEP-` + base64url de `{"u": "<URL del webhook>", "s": "<clave de firma whsec_…>"}`. Se genera en el navegador a partir de la dirección del panel.

---

## Licencia

[MIT](LICENSE). Úsalo, modifícalo y compártelo.
