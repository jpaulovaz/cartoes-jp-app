# Continuidade — AcerttaPay 8.5.0

Baseline integral confirmada: 8.4.5 homologada. 8.5.0 é piloto funcional de bottom sheets PWA com alça, encaixe, expansão/recolhimento e fechamento controlado pelos mesmos handlers dos formulários. Escopo: controladores compartilhados, Nova compra global e Central de Notificações. Apenas JS/CSS/UI, sem migrations ou regras financeiras. Validação em dispositivos é pendência de homologação.

Após este PATCH, continuar investigação de adoção gradual React/Ionic com base em `docs/roadmaps/REACT_IONIC_ESTUDO_8.5.0.md`. **Não iniciar migração do sistema sem novo aceite explícito.** Fase 3 anterior de operações assíncronas financeiras em lote permanece separada, ainda não implementada. Conexões Pluggy, compartilhamentos, permissões, rateios, competências e dados reais não devem ser alterados neste projeto de interface.
