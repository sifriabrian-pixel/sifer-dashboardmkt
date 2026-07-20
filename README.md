# PulseTrack · Meta Ads Dashboard

Dashboard interno para gestión de campañas Meta Ads con análisis IA optimizado por tokens.

## Stack
- Frontend: HTML + CSS + JS vanilla (sin frameworks)
- Backend: Vercel Serverless Functions (Node.js)
- IA: Claude Sonnet 4.6 vía Anthropic API
- Datos: Meta Ads MCP oficial (mcp.facebook.com/ads)

## Deploy en Vercel

### 1. Clonar / subir el proyecto
```bash
cd pulsetrack-dashboard
npm install
```

### 2. Login en Vercel
```bash
npx vercel login
```

### 3. Configurar variables de entorno en Vercel
En vercel.com → tu proyecto → Settings → Environment Variables:

| Variable | Valor |
|---|---|
| ANTHROPIC_API_KEY | Tu API key de Anthropic |
| DASHBOARD_KEY | Clave de acceso para Felipe (la que vos elijas) |

### 4. Deploy
```bash
npx vercel --prod
```

Vercel te da una URL tipo: `https://pulsetrack-dashboard.vercel.app`

### 5. Desarrollo local
```bash
# Crear archivo con variables locales
cp .env.example .env.local
# Editar .env.local con tus keys reales

# Correr en local
npx vercel dev
```

## Cómo usa Felipe el dashboard

1. Entra a la URL de Vercel
2. Ingresa la DASHBOARD_KEY que configuraste
3. El dashboard carga todas las cuentas de clientes a las que tiene acceso su usuario de Facebook (conectado vía Meta MCP)

## Optimización de tokens

- Las métricas de campañas vienen de Meta MCP (gratis)
- El análisis IA solo se genera para campañas marcadas como **Prioritarias**
- En el resto, el análisis IA es bajo demanda (botón manual)
- Estimación: ~$0.50/mes con uso normal de 70-100 campañas

## Estructura del proyecto
```
pulsetrack-dashboard/
├── api/
│   └── claude.js        # Serverless function — llama a Claude + Meta MCP
├── public/
│   ├── index.html       # App principal
│   ├── styles.css       # Estilos
│   └── app.js           # Lógica del dashboard
├── vercel.json          # Configuración de rutas
├── package.json
└── .env.example         # Variables de entorno de ejemplo
```
