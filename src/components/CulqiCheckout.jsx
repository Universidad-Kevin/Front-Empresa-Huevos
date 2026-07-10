import { useEffect, useRef, useState } from "react";
import { Button, Alert, Spinner } from "react-bootstrap";
import api from "../services/api";

const CULQI_PUBLIC_KEY = import.meta.env.VITE_CULQI_PUBLIC_KEY;

/**
 * Botón de pago con tarjeta vía Culqi.
 * Props:
 *   pedidoId  — ID del pedido a pagar
 *   total     — monto en soles (ej. 25.00)
 *   onSuccess — callback cuando el pago se completa
 *   onError   — callback con mensaje de error
 */
export default function CulqiCheckout({ pedidoId, total, onSuccess, onError }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const culqiRef = useRef(null);
  const handleCulqiCallbackRef = useRef(() => {});

  useEffect(() => {
    if (!CULQI_PUBLIC_KEY) return;

    const script = document.createElement("script");
    script.src = "https://checkout.culqi.com/js/v4";
    script.async = true;
    script.onload = () => {
      if (!window.Culqi) return;
      window.Culqi.publicKey = CULQI_PUBLIC_KEY;
      window.culqi = () => handleCulqiCallbackRef.current();
      culqiRef.current = window.Culqi;
    };
    document.head.appendChild(script);
    return () => { document.head.removeChild(script); };
  }, []);

  // Culqi.js v4 llama a window.culqi() sin argumentos al cerrar el formulario;
  // el resultado se lee de Culqi.token (éxito) o Culqi.error (fallo) — no de
  // window.culqiToken, que es de la API v2/v3 (deprecada). Se guarda en un
  // ref para que el listener registrado una sola vez en el useEffect siempre
  // llame a la versión más reciente (evita cierres obsoletos sobre props).
  handleCulqiCallbackRef.current = async () => {
    const Culqi = window.Culqi;
    if (!Culqi?.token) {
      if (Culqi?.error) setError(Culqi.error.user_message || "No se pudo procesar la tarjeta");
      return;
    }
    const token = Culqi.token.id;
    setLoading(true);
    setError("");
    try {
      const { data } = await api.post("/pagos/culqi/cargo", {
        pedido_id: pedidoId,
        culqi_token: token,
      });
      onSuccess?.(data);
    } catch (err) {
      const msg = err.response?.data?.error || "Error al procesar el pago";
      setError(msg);
      onError?.(msg);
    } finally {
      setLoading(false);
    }
  };

  const openCheckout = () => {
    if (!culqiRef.current) {
      setError("Culqi no está disponible. Verifica tu conexión.");
      return;
    }
    const amountCentavos = Math.round(parseFloat(total) * 100);
    // Culqi.js v4 exige Culqi.settings(...) antes de Culqi.open() — pasar la
    // configuración directo a open() (API v2/v3) no abre el formulario.
    culqiRef.current.settings({
      title: "CampOrganic",
      currency: "PEN",
      description: `Pedido #${pedidoId}`,
      amount: amountCentavos,
    });
    culqiRef.current.open();
  };

  if (!CULQI_PUBLIC_KEY) {
    return (
      <Alert variant="warning" className="mb-0">
        Pago con tarjeta no disponible (VITE_CULQI_PUBLIC_KEY no configurado).
      </Alert>
    );
  }

  return (
    <div>
      {error && <Alert variant="danger" className="mb-2">{error}</Alert>}
      <Button
        variant="primary"
        onClick={openCheckout}
        disabled={loading}
        className="w-100"
      >
        {loading ? (
          <><Spinner size="sm" className="me-2" />Procesando pago...</>
        ) : (
          `Pagar S/ ${parseFloat(total).toFixed(2)} con tarjeta`
        )}
      </Button>
    </div>
  );
}
