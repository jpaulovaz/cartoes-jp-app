const express = require('express');
const { createPeopleController } = require('../controllers/people.controller');

function createPeopleRouter(deps = {}) {
  const router = express.Router();
  const controller = createPeopleController(deps);

  router.post('/people/profile-photo', deps.ensureAuthenticated, controller.uploadProfilePhoto);
  router.post('/people/profile-photo/use-default', deps.ensureAuthenticated, controller.useDefaultProfilePhoto);
  router.post('/people/profile-photo/remove', deps.ensureAuthenticated, controller.removeProfilePhoto);
  router.post('/people/:id/photo', deps.ensureAuthenticated, controller.uploadPersonPhoto);
  router.post('/people/:id/photo/remove', deps.ensureAuthenticated, controller.removePersonPhoto);
  router.get('/people', deps.ensureAuthenticated, controller.renderPeoplePage);
  router.get('/settings', deps.ensureAuthenticated, controller.renderSettingsPage);
  router.post('/people/notification-preferences', deps.ensureAuthenticated, controller.saveNotificationPreferences);
  router.post('/settings/automation-whatsapp/enable', deps.ensureAuthenticated, controller.enableWhatsappAutomation);
  router.post('/settings/automation-whatsapp/disable', deps.ensureAuthenticated, controller.disableWhatsappAutomation);
  router.post('/people', deps.ensureAuthenticated, controller.savePerson);
  router.post('/settings/pix', deps.ensureAuthenticated, controller.savePixProfile);
  router.post('/people/:id/send-friend-request', deps.ensureAuthenticated, controller.sendFriendRequest);
  router.post('/friend-requests/:id/cancel', deps.ensureAuthenticated, controller.cancelFriendRequest);
  router.post('/friend-requests/:id/respond', deps.ensureAuthenticated, controller.respondFriendRequest);
  router.post('/people/:id/unfriend', deps.ensureAuthenticated, controller.unfriend);
  router.post('/people/:id/toggle', deps.ensureAuthenticated, controller.togglePerson);
  router.post('/people/:id/delete', deps.ensureAuthenticated, controller.deletePerson);
  router.post('/people/:id/set-owner', deps.ensureAuthenticated, controller.setOwner);

  return router;
}

module.exports = {
  createPeopleRouter
};
