package com.salva.project.backend.domain;

/**
 * What a user may do. Roles hold a set of these; users can have exceptions on top of their role.
 * An *_EDIT permission always includes the matching *_VIEW.
 */
public enum Permission {
	DASHBOARD_VIEW,
	REQUESTS_VIEW,
	REQUESTS_EDIT,
	/** See every transport. Without it a user sees (and edits) only the ones they take part in. */
	REQUESTS_VIEW_ALL,
	/** See money: values, taxes, costs, payments, everyone's share, the business results. */
	FINANCE_VIEW,
	EXPENSES_VIEW,
	EXPENSES_EDIT,
	STOCK_VIEW,
	STOCK_EDIT,
	PEOPLE_VIEW,
	PEOPLE_EDIT,
	STATUSES_EDIT,
	USERS_MANAGE,
	BACKUPS_MANAGE,
	IMPORT_SHEET,
	/** Fill and print the authorization terms (Termos) as PDF. */
	AGREEMENTS_GENERATE,
	/** Notas fiscais: prepare the monthly requests to the team, record and attach invoices. */
	INVOICES_MANAGE,
	/** Review, edit and approve the messages the system sends (Notificações). */
	NOTIFICATIONS_MANAGE;

	/** The VIEW permission an EDIT permission includes, or null. */
	public Permission impliedView() {
		return switch (this) {
			case REQUESTS_EDIT -> REQUESTS_VIEW;
			case EXPENSES_EDIT -> EXPENSES_VIEW;
			case STOCK_EDIT -> STOCK_VIEW;
			case PEOPLE_EDIT -> PEOPLE_VIEW;
			default -> null;
		};
	}
}
