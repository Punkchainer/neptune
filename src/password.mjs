// Forgot the panel password? Inside the VPS:
//   docker compose exec neptune node src/password.mjs reset && docker compose restart
// It removes the password set from the panel, so DASHBOARD_PASSWORD (.env) works again.
import { db, saveSecrets } from './store.mjs';

if (process.argv[2] !== 'reset') {
  console.log('Uso: node src/password.mjs reset');
  process.exit(1);
}
if (!db.secrets.passwordHash) {
  console.log('No hay contraseña cambiada desde el panel: vale la de DASHBOARD_PASSWORD (.env).');
} else {
  const { passwordHash, ...rest } = db.secrets;
  db.secrets = rest;
  saveSecrets({});
  console.log('Hecho. Reinicia Neptune y entra con la contraseña de DASHBOARD_PASSWORD (.env).');
}
