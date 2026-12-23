'use strict';

function createPurchaseCategoriesService(deps = {}) {
  return {
    create({ userId, name }) {
      const category = deps.createOrReusePurchaseCategory(userId, name);
      return { flash: { type: 'success', message: `${category.name} foi disponibilizada para novos lançamentos.` } };
    },

    rename({ userId, categoryId, name }) {
      const category = deps.renamePurchaseCategory(userId, categoryId, name);
      return { flash: { type: 'success', message: `Categoria renomeada para ${category.name}.` } };
    },

    remove({ userId, categoryId }) {
      const result = deps.removePurchaseCategory(userId, categoryId);
      const preserved = result.txnCount > 0 ? ` ${result.txnCount} compra(s) continuam categorizadas no histórico.` : '';
      const recurring = result.recurringCount > 0 ? ` ${result.recurringCount} recorrência(s) continuam usando essa categoria.` : '';
      return { flash: { type: 'success', message: `${result.category.name} foi removida dos novos lançamentos.${preserved}${recurring}` } };
    },

    restore({ userId, categoryId }) {
      const category = deps.setPurchaseCategoryActiveState(userId, categoryId, true);
      return { flash: { type: 'success', message: `${category.name} voltou a aparecer nos seletores.` } };
    }
  };
}

module.exports = { createPurchaseCategoriesService };
