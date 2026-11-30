"use client";

import {
  ArrowLeft,
  Dog,
  HeartHandshake,
  MapPin,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard } from "@/components/AuthCard";
import { Alerta, Button, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { RespuestaAuth, Rol } from "@/lib/types";
import { useRegistro } from "@/store/registro";
import { rutaInicio, useSesion } from "@/store/sesion";

const OPCIONES: {
  rol: Rol;
  icono: LucideIcon;
  titulo: string;
  texto: string;
}[] = [
  {
    rol: "OWNER",
    icono: Dog,
    titulo: "Soy dueño de mascota",
    texto: "Busco cuidadores de confianza para mis mascotas.",
  },
  {
    rol: "CAREGIVER",
    icono: HeartHandshake,
    titulo: "Soy cuidador",
    texto: "Quiero ofrecer paseos y cuidado de mascotas.",
  },
];

export default function SeleccionarRolPage() {
  const router = useRouter();
  const datos = useRegistro((s) => s.datos);
  const limpiar = useRegistro((s) => s.limpiar);
  const iniciarSesion = useSesion((s) => s.iniciarSesion);
  const [rol, setRol] = useState<Rol | null>(null);
  // Solo para cuidadores: dónde ofrece sus servicios (los dueños buscan por aquí).
  const [ciudad, setCiudad] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Si se entra directo a esta pantalla, primero hay que llenar "Crear cuenta".
  // (Mientras se envía no, porque al terminar se limpian los datos).
  useEffect(() => {
    if (!datos && !enviando) router.replace("/registro");
  }, [datos, enviando, router]);

  // Último paso del registro: envía los datos del paso anterior más el rol
  // a POST /auth/register y deja la sesión iniciada.
  async function crearCuenta() {
    if (!datos || !rol) return;
    setError(null);
    setEnviando(true);
    try {
      const { accessToken, user } = await api<RespuestaAuth>("/auth/register", {
        method: "POST",
        body: {
          name: datos.name,
          email: datos.email,
          password: datos.password,
          role: rol,
          ...(datos.phone ? { phone: datos.phone } : {}),
          ...(rol === "CAREGIVER" ? { city: ciudad.trim() } : {}),
        },
      });
      iniciarSesion(accessToken, user);
      limpiar();
      router.replace(rutaInicio(user));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo crear la cuenta",
      );
      setEnviando(false);
    }
  }

  return (
    <AuthCard
      titulo="¿Cómo usarás Pawlie?"
      subtitulo="Elige tu rol para personalizar tu experiencia"
      foto="/fotos/conejo.jpg"
      frase="Cada patita cuenta"
    >
      <div className="flex flex-col gap-4">
        {error && <Alerta>{error}</Alerta>}
        {OPCIONES.map((opcion) => (
          <button
            key={opcion.rol}
            type="button"
            onClick={() => setRol(opcion.rol)}
            aria-pressed={rol === opcion.rol}
            className={`flex items-center gap-4 rounded-3xl border-2 p-5 text-left transition-colors ${
              rol === opcion.rol
                ? "border-naranja bg-naranja-claro"
                : "border-crema-oscuro bg-white hover:border-naranja/50"
            }`}
          >
            <span
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${
                rol === opcion.rol
                  ? "bg-white text-naranja"
                  : "bg-crema text-icono"
              }`}
            >
              <opcion.icono size={28} strokeWidth={1.75} />
            </span>
            <span>
              <span className="block font-extrabold">{opcion.titulo}</span>
              <span className="text-sm text-tinta-suave">{opcion.texto}</span>
            </span>
          </button>
        ))}
        {rol === "CAREGIVER" && (
          <Input
            id="ciudad"
            label="¿En qué ciudad o barrio ofreces tus servicios?"
            placeholder="Ej: San Fernando, Cali"
            icono={MapPin}
            value={ciudad}
            maxLength={100}
            onChange={(e) => setCiudad(e.target.value)}
          />
        )}
        <Button
          onClick={crearCuenta}
          disabled={!rol || enviando || (rol === "CAREGIVER" && !ciudad.trim())}
        >
          {enviando ? "Creando cuenta…" : "Crear cuenta"}
        </Button>
        <Link
          href="/registro"
          className="flex items-center justify-center gap-1 text-sm font-bold text-tinta-suave"
        >
          <ArrowLeft size={16} /> Volver
        </Link>
      </div>
    </AuthCard>
  );
}
