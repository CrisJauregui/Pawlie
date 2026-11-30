import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { CONTRASENA_DEMO, DUENA, iniciarSesion } from "./helpers";

// Buscar un cuidador y reservar (F1) de punta a punta: la dueña recorre el
// asistente de 5 pasos (cuidador → mascota → servicio → fecha y hora →
// resumen) y la reserva queda guardada en el backend.
// Se reserva con Andrés para no chocar con la prueba de seguimiento, que usa
// a Camila.
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";
const CUIDADOR = {
  email: "andres@pawlie.com",
  nombre: "Andrés Molina",
  ciudad: "Ciudad Jardín, Cali",
};
const SERVICIO = "Paseo de 30 minutos";
const MASCOTA = "Max";

interface Franja {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

interface SolicitudApi {
  id: string;
  status: string;
  startAt: string;
  endAt: string;
  notes: string | null;
  pet: { name: string };
  service: { name: string };
  caregiver: { name: string };
}

async function tokenDe(api: APIRequestContext, email: string) {
  const res = await api.post(`${API_URL}/auth/login`, {
    data: { email, password: CONTRASENA_DEMO },
  });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { accessToken: string }).accessToken;
}

const conToken = (token: string) => ({ Authorization: `Bearer ${token}` });

const aMinutos = (hora: string) =>
  Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const aHora = (minutos: number) =>
  `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
// Fecha y hora de Colombia (UTC-5) → milisegundos, igual que el frontend.
const instante = (fecha: string, hora: string) =>
  new Date(`${fecha}T${hora}:00-05:00`).getTime();

// "09:30" → "9:30 a. m.", como lo muestran los botones de hora.
function horaLegible(hora: string): string {
  const [h, m] = hora.split(":").map(Number);
  const sufijo = h < 12 ? "a. m." : "p. m.";
  const hora12 = h % 12 === 0 ? 12 : h % 12;
  return `${hora12}:${String(m).padStart(2, "0")} ${sufijo}`;
}

// La pantalla ofrece todas las horas de la disponibilidad, sin saber cuáles ya
// están reservadas. Para que la prueba no dependa de ejecuciones anteriores,
// se busca por la API el primer día con al menos `cuantas` horas libres de
// Andrés (sin reservas vivas que se crucen).
async function horasLibres(api: APIRequestContext, cuantas: number) {
  const tokenDuena = await tokenDe(api, DUENA.email);
  const tokenCuidador = await tokenDe(api, CUIDADOR.email);

  const cuidadores = (await (
    await api.get(`${API_URL}/caregivers`, { headers: conToken(tokenDuena) })
  ).json()) as { id: string; name: string }[];
  const andres = cuidadores.find((c) => c.name === CUIDADOR.nombre)!;
  const perfil = (await (
    await api.get(`${API_URL}/caregivers/${andres.id}`, {
      headers: conToken(tokenDuena),
    })
  ).json()) as {
    services: { id: string; name: string; durationMinutes: number }[];
    availability: Franja[];
  };
  const duracion = perfil.services.find(
    (s) => s.name === SERVICIO,
  )!.durationMinutes;

  const ocupadas = (
    (await (
      await api.get(`${API_URL}/requests/me`, {
        headers: conToken(tokenCuidador),
      })
    ).json()) as SolicitudApi[]
  )
    .filter((r) => ["PENDIENTE", "ACEPTADA", "EN_CURSO"].includes(r.status))
    .map((r) => ({
      inicio: new Date(r.startAt).getTime(),
      fin: new Date(r.endAt).getTime(),
    }));

  for (let dias = 1; dias <= 120; dias++) {
    const fecha = new Date(Date.now() + dias * 86_400_000).toLocaleDateString(
      "en-CA",
      { timeZone: "America/Bogota" },
    );
    const dia = new Date(`${fecha}T00:00:00Z`).getUTCDay();
    const libres: string[] = [];
    for (const franja of perfil.availability.filter(
      (f) => f.dayOfWeek === dia,
    )) {
      for (
        let m = aMinutos(franja.startTime);
        m + duracion <= aMinutos(franja.endTime);
        m += 30
      ) {
        const hora = aHora(m);
        const inicio = instante(fecha, hora);
        const fin = inicio + duracion * 60_000;
        // Se deja un servicio completo de separación entre horas elegidas.
        const cruza = [
          ...ocupadas,
          ...libres.map((h) => ({
            inicio: instante(fecha, h),
            fin: instante(fecha, h) + duracion * 60_000,
          })),
        ].some((o) => o.inicio < fin && o.fin > inicio);
        if (!cruza) libres.push(hora);
        if (libres.length === cuantas) {
          return { fecha, horas: libres, andresId: andres.id, tokenDuena };
        }
      }
    }
  }
  throw new Error("Andrés no tiene horas libres en los próximos 120 días");
}

// Pasos 1 a 3 del asistente: buscar a Andrés, elegir a Max y el paseo.
async function elegirCuidadorMascotaYServicio(page: Page) {
  await page.goto("/buscar");
  await expect(page.getByText("Reservar un servicio")).toBeVisible();

  // Paso 1: filtrar por barrio y elegir al cuidador.
  await page.getByLabel("Ciudad o barrio").fill("Ciudad Jardín");
  const tarjeta = page
    .getByRole("listitem")
    .filter({ hasText: CUIDADOR.nombre });
  await expect(tarjeta).toContainText(CUIDADOR.ciudad);
  await expect(
    page.getByRole("listitem").filter({ hasText: "Camila Ruiz" }),
  ).toHaveCount(0);
  await tarjeta.getByRole("button", { name: "Elegir cuidador" }).click();

  // Paso 2: la mascota.
  await expect(page.getByText("¿Para cuál mascota es?")).toBeVisible();
  await page
    .getByRole("button")
    .filter({ has: page.getByText(MASCOTA, { exact: true }) })
    .click();

  // Paso 3: el servicio (solo aparecen los de Andrés).
  await expect(page.getByText("Servicios de Andrés")).toBeVisible();
  await page.getByRole("button").filter({ hasText: SERVICIO }).click();
  await expect(page.getByText("¿Cuándo lo necesitas?")).toBeVisible();
}

// Paso 4: fecha y hora, y pasar al resumen.
async function elegirHorario(page: Page, fecha: string, hora: string) {
  await page.getByLabel("Fecha", { exact: true }).fill(fecha);
  await page
    .getByRole("button", { name: horaLegible(hora), exact: true })
    .click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Resumen de tu solicitud")).toBeVisible();
}

async function cancelar(api: APIRequestContext, token: string, id: string) {
  const res = await api.patch(`${API_URL}/requests/${id}/cancel`, {
    headers: conToken(token),
  });
  expect(res.ok()).toBeTruthy();
}

test("la dueña busca un cuidador y reserva un paseo", async ({
  page,
  request,
}) => {
  const { fecha, horas, tokenDuena } = await horasLibres(request, 1);
  const hora = horas[0];
  const notas = `Max es muy sociable ${Date.now()}`;

  await iniciarSesion(page, DUENA);
  await elegirCuidadorMascotaYServicio(page);
  await elegirHorario(page, fecha, hora);

  // Paso 5: el resumen muestra lo elegido.
  await expect(
    page.getByText(`${CUIDADOR.nombre} · ${CUIDADOR.ciudad}`),
  ).toBeVisible();
  await expect(page.getByText(SERVICIO)).toBeVisible();
  await expect(page.getByText(MASCOTA, { exact: true })).toBeVisible();
  await page.getByLabel("Notas para el cuidador (opcional)").fill(notas);
  await page.getByRole("button", { name: "Enviar solicitud" }).click();

  // Queda en el detalle de la nueva solicitud, pendiente.
  await expect(page).toHaveURL(/\/servicios\/[0-9a-f-]{36}$/);
  await expect(page.getByText("¡Solicitud enviada!")).toBeVisible();
  const id = page.url().split("/").pop()!;

  // Persistencia: el backend guardó la reserva con los datos elegidos.
  const res = await request.get(`${API_URL}/requests/${id}`, {
    headers: conToken(tokenDuena),
  });
  expect(res.ok()).toBeTruthy();
  const guardada = (await res.json()) as SolicitudApi;
  expect(guardada.status).toBe("PENDIENTE");
  expect(guardada.caregiver.name).toBe(CUIDADOR.nombre);
  expect(guardada.pet.name).toBe(MASCOTA);
  expect(guardada.service.name).toBe(SERVICIO);
  expect(guardada.notes).toBe(notas);
  expect(new Date(guardada.startAt).getTime()).toBe(instante(fecha, hora));

  // Al recargar la pantalla sigue ahí (viene de la base de datos).
  await page.reload();
  await expect(page.getByText("¡Solicitud enviada!")).toBeVisible();

  // Se cancela para liberar el horario de Andrés.
  await cancelar(request, tokenDuena, id);
});

test("si el horario se ocupa antes de enviar, avisa y deja elegir otra hora", async ({
  page,
  request,
}) => {
  const { fecha, horas, andresId, tokenDuena } = await horasLibres(request, 2);
  const [primera, segunda] = horas;

  await iniciarSesion(page, DUENA);
  await elegirCuidadorMascotaYServicio(page);
  await elegirHorario(page, fecha, primera);

  // Mientras la dueña revisa el resumen, esa hora se reserva por la API.
  const perfil = (await (
    await request.get(`${API_URL}/caregivers/${andresId}`, {
      headers: conToken(tokenDuena),
    })
  ).json()) as { services: { id: string; name: string }[] };
  const mascotas = (await (
    await request.get(`${API_URL}/pets`, { headers: conToken(tokenDuena) })
  ).json()) as { id: string; name: string }[];
  const otra = await request.post(`${API_URL}/requests`, {
    headers: conToken(tokenDuena),
    data: {
      caregiverId: andresId,
      serviceId: perfil.services.find((s) => s.name === SERVICIO)!.id,
      petId: mascotas.find((m) => m.name === MASCOTA)!.id,
      startAt: new Date(instante(fecha, primera)).toISOString(),
    },
  });
  expect(otra.status()).toBe(201);
  const idOtra = ((await otra.json()) as { id: string }).id;

  // El backend responde 409 y la pantalla lo explica.
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(
    page.getByText("El cuidador ya tiene una reserva en ese horario"),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/buscar$/);

  // "Elegir otra hora" vuelve al paso 4 con la fecha ya puesta.
  await page.getByRole("button", { name: "Elegir otra hora" }).click();
  await expect(page.getByText("¿Cuándo lo necesitas?")).toBeVisible();
  await expect(page.getByLabel("Fecha", { exact: true })).toHaveValue(fecha);
  await page
    .getByRole("button", { name: horaLegible(segunda), exact: true })
    .click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Enviar solicitud" }).click();

  await expect(page).toHaveURL(/\/servicios\/[0-9a-f-]{36}$/);
  await expect(page.getByText("¡Solicitud enviada!")).toBeVisible();
  const id = page.url().split("/").pop()!;

  await cancelar(request, tokenDuena, idOtra);
  await cancelar(request, tokenDuena, id);
});

test("sin cuidadores para el filtro, lo dice", async ({ page }) => {
  await iniciarSesion(page, DUENA);
  await page.goto("/buscar");
  await page.getByLabel("Ciudad o barrio").fill("Pasto");
  await expect(
    page.getByText("No encontramos cuidadores con esos filtros"),
  ).toBeVisible();
});
