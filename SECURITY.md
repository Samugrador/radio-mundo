# Política de segurança

## Versões com suporte

Mantenho a versão mais recente disponível no branch principal como a versão suportada para receber correções de segurança.

## Relato de vulnerabilidades

Se você encontrar uma vulnerabilidade, não publique detalhes em issues ou discussões públicas. Quando o recurso **Private vulnerability reporting** estiver disponível, use-o pela seção Security deste repositório para enviar o relato de forma privada.

Se esse recurso não estiver disponível, abra uma issue neste repositório apenas solicitando um canal privado para relatar uma questão de segurança. Não inclua detalhes técnicos, dados sensíveis ou passos de reprodução na issue pública. Vou orientar o envio das informações por um meio privado.

Inclua no relato privado uma descrição do problema, os passos necessários para reproduzi-lo e o impacto potencial. Vou avaliar as informações antes de qualquer divulgação pública.

## Escopo

Esta política cobre o código-fonte do Rádio Mundo (HTML, CSS e JavaScript) e a forma como utilizo dados e endereços recebidos do diretório Radio Browser.

Não administro a infraestrutura do Radio Browser, os servidores de transmissão das emissoras ou os sites externos das estações. Problemas nesses serviços devem ser comunicados aos respectivos responsáveis. Falhas na validação ou no tratamento desses recursos pelo Rádio Mundo fazem parte do escopo desta política.

## Medidas de segurança

Implementei uma política de segurança de conteúdo (CSP), validação de URLs de transmissão, restrição da reprodução a endereços HTTPS compatíveis, tratamento de metadados externos como conteúdo não confiável, limites para o tamanho das respostas e uso de CORS anônimo no player. Não mantenho autenticação de usuários, backend próprio, banco de dados ou armazenamento persistente de informações pessoais.

Essas medidas reduzem a superfície de risco, mas não garantem o comportamento de servidores externos. Uma emissora pode estar indisponível, mal configurada ou utilizar redirecionamentos incompatíveis. O navegador também pode apresentar uma solicitação de autenticação originada por um servidor externo; o Rádio Mundo não solicita credenciais. Cancele qualquer solicitação desse tipo e não informe usuário ou senha.
