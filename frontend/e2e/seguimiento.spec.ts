import { expect, test, type APIRequestContext } from "@playwright/test";
import { CONTRASENA_DEMO, CUIDADORA, DUENA, iniciarSesion } from "./helpers";

// Flujo de seguimiento y reseña (F3) de punta a punta.
// Los pasos del cuidador (aceptar, iniciar, publicar y finalizar) se hacen
// llamando a la API, así la prueba se enfoca en lo que ve la dueña.
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

interface Franja {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

async function tokenDe(api: APIRequestContext, email: string) {
  const res = await api.post(`${API_URL}/auth/login`, {
    data: { email, password: CONTRASENA_DEMO },
  });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { accessToken: string }).accessToken;
}

const conToken = (token: string) => ({ Authorization: `Bearer ${token}` });

// La dueña reserva con Camila en el primer horario libre (cada ejecución usa
// uno distinto) y Camila la acepta e inicia. Devuelve el id y los tokens.
async function servicioEnCurso(api: APIRequestContext) {
  const tokenDuena = await tokenDe(api, DUENA.email);
  const tokenCuidadora = await tokenDe(api, CUIDADORA.email);

  const cuidadores = (await (
    await api.get(`${API_URL}/caregivers`, { headers: conToken(tokenDuena) })
  ).json()) as { id: string; name: string }[];
  const camila = cuidadores.find((c) => c.name.startsWith("Camila"))!;
  const perfil = (await (
    await api.get(`${API_URL}/caregivers/${camila.id}`, {
      headers: conToken(tokenDuena),
    })
  ).json()) as {
    services: { id: string; durationMinutes: number }[];
    availability: Franja[];
  };
  const servicio = perfil.services[0];
  const mascotas = (await (
    await api.get(`${API_URL}/pets`, { headers: conToken(tokenDuena) })
  ).json()) as { id: string }[];

  // Busca día por día un horario de Camila que todavía esté libre.
  let id: string | null = null;
  for (let dias = 1; dias <= 120 && !id; dias++) {
    const fecha = new Date(Date.now() + dias * 86_400_000);
    const dia = fecha.getUTCDay();
    for (const franja of perfil.availability.filter(
      (f) => f.dayOfWeek === dia,
    )) {
      const inicio = Number(franja.startTime.slice(0, 2));
      const fin = Number(franja.endTime.slice(0, 2));
      for (
        let hora = inicio;
        hora * 60 + servicio.durationMinutes <= fin * 60 && !id;
        hora++
      ) {
        const res = await api.post(`${API_URL}/requests`, {
          headers: conToken(tokenDuena),
          data: {
            caregiverId: camila.id,
            serviceId: servicio.id,
            petId: mascotas[0].id,
            // Hora de Colombia (UTC-5), igual que la disponibilidad.
            startAt: `${fecha.toISOString().slice(0, 10)}T${String(hora).padStart(2, "0")}:00:00-05:00`,
          },
        });
        if (res.status() === 201)
          id = ((await res.json()) as { id: string }).id;
      }
    }
  }
  expect(id).not.toBeNull();

  for (const accion of ["accept", "start"]) {
    const res = await api.patch(`${API_URL}/requests/${id}/${accion}`, {
      headers: conToken(tokenCuidadora),
    });
    expect(res.ok()).toBeTruthy();
  }
  return { id: id!, tokenDuena, tokenCuidadora };
}

test("la dueña ve los avances del cuidador sin recargar la página", async ({
  page,
  request,
}) => {
  // El seguimiento se refresca cada 15 segundos: se da tiempo de sobra.
  test.setTimeout(60_000);
  const { id, tokenCuidadora } = await servicioEnCurso(request);

  await iniciarSesion(page, DUENA);
  await page.goto(`/servicios/${id}`);
  await expect(page.getByText("Estado del servicio")).toBeVisible();
  await expect(
    page.getByText("El cuidador todavía no ha publicado actualizaciones"),
  ).toBeVisible();

  // Camila publica un avance; la pantalla debe mostrarlo sola.
  const mensaje = `Llegamos al parque ${Date.now()}`;
  const res = await request.post(`${API_URL}/requests/${id}/updates`, {
    headers: conToken(tokenCuidadora),
    data: { message: mensaje },
  });
  expect(res.ok()).toBeTruthy();
  // Aparece en la última actualización y en la línea de tiempo.
  await expect(page.getByText(mensaje).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByText("El cuidador todavía no ha publicado actualizaciones"),
  ).toHaveCount(0);
});

test("la dueña califica el servicio finalizado una sola vez", async ({
  page,
  request,
}) => {
  const { id, tokenDuena, tokenCuidadora } = await servicioEnCurso(request);
  const fin = await request.patch(`${API_URL}/requests/${id}/complete`, {
    headers: conToken(tokenCuidadora),
  });
  expect(fin.ok()).toBeTruthy();

  await iniciarSesion(page, DUENA);
  await page.goto(`/servicios/${id}`);
  await expect(page.getByText("¿Cómo fue tu experiencia?")).toBeVisible();

  await page.getByRole("radio", { name: "5 estrellas" }).click();
  await page.getByRole("button", { name: "Muy puntual" }).click();
  await page
    .getByPlaceholder("¿Qué fue lo que más te gustó del servicio?")
    .fill("Camila fue muy cuidadosa");
  await page.getByRole("button", { name: "Enviar reseña" }).click();
  await expect(page.getByText("Tu reseña quedó guardada")).toBeVisible();

  // Persistencia: al recargar sigue la reseña y ya no está el formulario.
  await page.reload();
  await expect(page.getByText("Camila fue muy cuidadosa")).toBeVisible();
  await expect(page.getByText("¿Cómo fue tu experiencia?")).toHaveCount(0);

  // El backend no deja calificar dos veces.
  const otra = await request.post(`${API_URL}/requests/${id}/review`, {
    headers: conToken(tokenDuena),
    data: { rating: 4 },
  });
  expect(otra.status()).toBe(409);
});

test("un servicio que no es de la dueña muestra 'no encontrada'", async ({
  page,
}) => {
  await iniciarSesion(page, DUENA);
  await page.goto("/servicios/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("Solicitud no encontrada")).toBeVisible();
});
