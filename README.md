# Tetris — React + C#

Tetris clássico jogável no navegador e no celular, em português. O jogo foi
rebuildado com **React (frontend)** e **C# ASP.NET Core (backend)**.

## Estrutura

```
frontend/   React + Vite + TypeScript — desenha o jogo (canvas) e toda a interface
backend/    ASP.NET Core (.NET 8, C#) — Minimal API + serve o build do frontend
```

## Como rodar

### Opção 1 — só jogar (recomendado)

```bash
cd backend
dotnet run
```

Abra http://localhost:5191 no navegador. O backend serve o jogo já
compilado (pasta `backend/wwwroot`).

### Opção 2 — desenvolver o frontend

```bash
cd frontend
npm install
npm run dev
```

O Vite sobe em http://localhost:5173. Para gerar o build que o backend serve:

```bash
cd frontend
npm run build   # gera backend/wwwroot
cd ../backend
dotnet run
```

## API de recordes (backend)

Os recordes ficam salvos em `backend/records.json`.

- `GET /api/records` — lista os 10 melhores recordes
- `POST /api/records` — salva um recorde:
  `{ "name": "João", "score": 1200, "lines": 15, "level": 2 }`

## Como jogar

- **Teclado:** setas para mover e descer, ↑ ou X para girar, Espaço para
  queda instantânea, C para guardar a peça, P para pausar.
- **Celular:** botões na tela; toque no tabuleiro gira, deslize para baixo
  é queda instantânea.

## Recursos

- 7 peças clássicas com sorteio justo (7-bag), peça fantasma, guardar/trocar
  peça, próximas 3 peças
- Pontuação clássica (até 800 por Tetris × nível), níveis que aceleram a
  cada 10 linhas, sons e recorde da sessão
- Recordes salvos no servidor (top 10)

## Requisitos

- .NET 8 SDK
- Node.js 20+ e npm
