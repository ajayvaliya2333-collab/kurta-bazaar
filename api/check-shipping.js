const BASE = "https://apiv2.shiprocket.in/v1/external";
const PICKUP_PINCODE = "401208"; // Vasai East pincode (change to "400066" for Borivali East)

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const pincode = searchParams.get("pincode");
  const weight = searchParams.get("weight") || "0.5";
  const cod = searchParams.get("cod") || "0";

  // Check that the customer typed a valid 6-digit pincode
  if (!pincode || !/^\d{6}$/.test(pincode)) {
    return Response.json(
      { error: "Please enter a valid 6-digit pincode." },
      { status: 400 }
    );
  }

  try {
    // 1. Log in to Shiprocket using the hidden variables saved in Vercel
    const authRes = await fetch(`${BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: process.env.SR_EMAIL,
        password: process.env.SR_PASSWORD,
      }),
    });
    const authData = await authRes.json();
    const token = authData.token;

    if (!token) {
      return Response.json(
        { error: "Shiprocket login failed. Check SR_EMAIL and SR_PASSWORD in Vercel." },
        { status: 401 }
      );
    }

    // 2. Ask Shiprocket for courier rates to the customer's pincode
    const params = new URLSearchParams({
      pickup_postcode: PICKUP_PINCODE,
      delivery_postcode: pincode,
      weight: String(weight), // 0.5 = 1 kurta, 1.0 = 3-kurta bundle, 2.0 = 5-kurta bundle
      cod: cod === "1" ? "1" : "0", // 1 = Cash on Delivery, 0 = Prepaid
    });

    const srRes = await fetch(
      `${BASE}/courier/serviceability/?${params.toString()}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const srData = await srRes.json();
    const couriers = srData?.data?.available_courier_companies || [];

    // Remove couriers that don't have a valid price
    const validCouriers = couriers.filter(
      (c) => typeof c.rate === "number" || !isNaN(parseFloat(c.rate))
    );

    if (validCouriers.length === 0) {
      return Response.json({
        serviceable: false,
        message: "Delivery not available for this pincode.",
      });
    }

    // Pick the cheapest courier company from the list
    validCouriers.sort((a, b) => Number(a.rate) - Number(b.rate));
    const best = validCouriers[0];

    // Send the final shipping answer back to your website
    return Response.json({
      serviceable: true,
      courier_name: best.courier_name,
      total_rate: Number(best.rate),
      freight_charge: Number(best.freight_charge),
      cod_charges: Number(best.cod_charges || 0),
      cod_available: Number(best.cod) === 1,
      etd: best.etd || "4–6 business days",
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
