# Vendora Beauty Moçambique — Architecture & Design

## Direcção
Loja editorial de cosmética para Moçambique, combinando campanhas de beleza premium com checkout simples, suporte a contacto por telefone/WhatsApp e pagamento Payted.

## Design
A linguagem usa pele luminosa, materiais tácteis, fundos quentes e produto apresentado como objecto de desejo. A navegação mantém ritmo rápido no telemóvel, com terracota como cor proprietária de CTA e superfícies marfim/areia para transmitir cuidado e confiança.

## Fluxo de compra
1. O cliente escolhe **Comprar agora** ou adiciona o produto ao carrinho.
2. O carrinho é guardado temporariamente no `sessionStorage` e o cliente entra em `/checkout`.
3. O formulário recolhe nome, telefone, WhatsApp, email opcional, província, cidade e bairro.
4. A cidade escolhida actualiza automaticamente o código postal de referência.
5. O servidor cria um pagamento Payted em MZN para M-Pesa ou e-Mola, usando `PAYTECH_SECRET_KEY` e o endpoint `/api/v1/payments`.
6. O cliente confirma o pedido no telemóvel; o endpoint `/api/payted/webhook` valida as notificações assinadas.

## Segurança
A chave secreta só é lida no servidor. A chave pública fica configurada no cofre para futuras integrações client-side, mas o fluxo actual não recolhe dados de cartão no site. O webhook valida HMAC-SHA256 através de `X-Payted-Signature`; a persistência de encomendas e estados deverá ser ligada à tabela de encomendas antes do lançamento.

## Media e administração
O upload de imagens/vídeos é restrito ao `/admin`. A homepage não contém controlos de upload. O painel permite criar, editar, publicar e apagar produtos, gerir o destaque, pré-visualizar media, actualizar encomendas/clientes e guardar definições no `localStorage` do navegador. A próxima evolução deve ligar estas operações à base de dados, autenticação de administrador e object storage para uso multi-utilizador.
