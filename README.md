# Neptune · Kit de desarrollo

**Neptune** es un kit **open source** (MIT) que ejecuta la **Estrategia 3K** en tu propio servidor. Recibe cada setup de la Plataforma por un webhook firmado y lo convierte en **una sola operación** en **Bitunix**, con tus take profits, tu break-even y tus límites. Arranca en **simulación**: opera en papel con precios reales y sin dinero hasta que tú decidas lo contrario.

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
  - [Paso 7 · Configura tu estrategia y prueba](#paso-7--configura-tu-estrategia-y-prueba)
- [Pasar a modo real (Bitunix)](#pasar-a-modo-real-bitunix)
- [Mantenimiento](#mantenimiento)
- [HTTPS con tu dominio (opcional)](#https-con-tu-dominio-opcional)
- [Solución de problemas](#solución-de-problemas)
- [Instalación manual](#instalación-manual)
- [Para desarrolladores](#para-desarrolladores)
- [Licencia](#licencia)

---

## Qué hace

- **Solo acepta avisos firmados de la Plataforma.** Cada aviso se comprueba con una clave de firma (HMAC-SHA256) que Neptune crea solo. Nadie puede abrir operaciones enviando avisos falsos a tu IP.
- **Una orden limit por setup, nunca repetida.** Cada setup entra con una orden **LIMIT** en su precio de entrada, con su stop y su objetivo. Aunque el aviso llegue dos veces o Neptune se reinicie, el setup se ejecuta una sola vez. Si la orden no se llena a tiempo, o la estrategia cierra el setup antes, se cancela.
- **Hasta 5 take profits parciales.** Cada uno se mide en R (1R = la distancia de la entrada al stop) y cobra el % de la posición que elijas. Lo que queda se cierra en el objetivo del setup.
- **Stop a break-even** después del TP que elijas, con un pequeño margen para comisiones, y **stop escalonado** opcional: tras cada TP, el stop sube al TP anterior.
- **Filtros:** grados (CONF+, CONF, ENTRADA, WATCH), LONG o SHORT, monedas permitidas o excluidas.
- **Tamaño:** margen fijo en USDT o riesgo en % del saldo, con tu apalancamiento y margen aislado o cruzado.
- **Límites de seguridad:** máximo de operaciones activas, una por par, pérdida máxima del día en R y avisos caducados.
- **Panel web:** resultado y curva, posiciones con su escalera de stop, TPs y objetivo en vivo, registro de cada acción y un **centro de ayuda completo** dentro del propio panel.

---

## Instalación paso a paso

### Qué necesitas

| | |
|---|---|
| **Un VPS** | Ubuntu 22.04 / 24.04 o Debian 12, con **1 GB de RAM** y 1 CPU. Cualquier proveedor sirve. |
| **Acceso root** | El usuario `root` o un usuario con `sudo`. |
| **Plan Pro en la Plataforma** | La Estrategia 3K es del plan Pro. |
| **Cuenta de Bitunix** | Solo para el modo real. Para simular no hace falta. |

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

La Plataforma envía un aviso de prueba y, en unos segundos, Neptune pasa a **Conectada**. Desde ese momento los setups de la Estrategia 3K llegan solos.

> El código lleva la dirección de tu Neptune y su clave de firma. **No lo compartas.** Si lo has compartido, pulsa **Generar uno nuevo** en Conexión y vuelve a conectarlo.

### Paso 7 · Configura tu estrategia y prueba

1. En **Estrategia** elige grados, tamaño, take profits, break-even y límites. Pulsa **Guardar**.
2. En **Conexión › Probar el flujo** pulsa **Lanzar setup de prueba**: verás una operación simulada en BTC en la **Mesa**, con tus TPs y tu break-even.
3. Deja Neptune en simulación unos días y mira cómo se comporta con setups reales.

Toda la configuración está explicada en **Ayuda**, dentro del panel.

---

## Pasar a modo real (Bitunix)

1. En Bitunix, ve a **API** y crea una clave con permiso de **futuros / trading**.
   - **No** actives el permiso de **retiro**. Neptune nunca lo necesita.
   - Si puedes, limita la clave a la **IP de tu VPS**.
2. Pon tu cuenta de futuros en **modo one-way** (posición única).
3. En Neptune › **Conexión**, pega la API key y el secret, pulsa **Guardar** y después **Probar conexión**: verás tu saldo disponible.
4. Pulsa **Pasar a real** y escribe `ACEPTO`.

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

```bash
cd /opt/neptune && git pull && docker compose up -d --build
```

O vuelve a ejecutar el instalador: detecta la instalación y la actualiza. Tus ajustes, claves y operaciones se conservan.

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
DASHBOARD_PASSWORD=tu-clave PORT=8080 DATA_DIR=./data node src/server.mjs
```

Para dejarlo siempre encendido, usa `systemd` o `pm2`.

---

## Para desarrolladores

### Estructura

| Archivo | Qué hace |
|---|---|
| `src/server.mjs` | Servidor HTTP: webhook, sesión, API y archivos del panel. |
| `src/engine.mjs` | Motor: filtros, tamaño, orden limit, TPs, break-even y cierres. |
| `src/bitunix.mjs` | Cliente firmado de la API de futuros de Bitunix. |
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
  "sentAt": "2026-12-02T10:15:00Z",
  "text": "Estrategia 3K · nuevo setup en BTCUSDT…",
  "data": {
    "status": "open",
    "setupId": "…",
    "pair": "BTCUSDT",
    "coin": "BTC",
    "side": "LONG",
    "grade": "CONF",
    "entry": 60000,
    "sl": 59400,
    "tp": 60600,
    "openedAt": "2026-12-02T10:15:00Z"
  }
}
```

Al cerrarse el setup llega el mismo `setupId` con `"status": "closed"`. Los avisos con un `id` ya recibido se ignoran.

Respuestas: `200` aceptado · `400` formato no reconocido · `401` firma inválida · `413` cuerpo de más de 64 KB.

### Código de conexión

`NEP-` + base64url de `{"u": "<URL del webhook>", "s": "<clave de firma whsec_…>"}`. Se genera en el navegador a partir de la dirección del panel.

---

## Licencia

[MIT](LICENSE). Úsalo, modifícalo y compártelo.
