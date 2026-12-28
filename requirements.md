# Requisitos — Vendora Beauty Moçambique

## Objectivo
Criar uma marca de comércio electrónico premium para cosméticos, skincare, haircare, barba e cuidados dos lábios, dedicada a clientes em Moçambique.

## Experiência pública
A homepage apresenta campanha visual, categorias de beleza, produtos em destaque, preços, promoções, prova social e chamadas à acção. O cliente pode adicionar ao carrinho ou clicar em **Comprar agora** para iniciar directamente o checkout.

## Checkout moçambicano
Antes do pagamento, o cliente preenche nome completo, número de telefone, WhatsApp, email opcional, província, cidade e bairro. O código postal é preenchido automaticamente a partir da província e cidade seleccionadas. O pagamento é iniciado através de débito directo Payted em ambiente sandbox, com moeda MZN, sem recolher dados de cartão no site.

## Painel de administração
A rota `/admin` funciona como back office interactivo para gerir produtos, estado publicado/rascunho, destaque da homepage, encomendas, clientes, definições, conteúdos de campanha, imagens e vídeos. Upload de media e pré-visualização ficam exclusivamente no painel admin; a homepage não exibe controlos de upload. Os dados operacionais do painel ainda persistem no navegador nesta etapa; encomendas e linhas de encomenda já são persistidas na base de dados. A ligação do catálogo e do painel administrativo à base de dados será a etapa seguinte.

## Automação e produção
As chaves Payted sandbox são guardadas no cofre seguro do projecto e nunca são enviadas para o navegador. O endpoint server-side usa `PAYTECH_SECRET_KEY` e pode mudar para credenciais de produção quando o dashboard Payted fornecer as chaves live.

## Próximas ligações de produção
Catálogo e stock persistentes, media storage, sincronização do painel administrativo, validação final de códigos postais, logística/entrega e configuração das credenciais live.
