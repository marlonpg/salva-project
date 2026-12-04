package com.salva.project.backend.domain;

/**
 * What a request status MEANS to the system. Statuses themselves are user-managed records;
 * the kind is what drives behaviour (dashboard "needs attention" lists, import fallback).
 */
public enum StatusKind {
	/** Finished, nothing left to do. */
	DONE,
	/** Waiting for money to come in. */
	PAYMENT_PENDING,
	/** Waiting for an invoice (nota fiscal) to be issued. */
	NF_PENDING,
	/** Anything else still open (scheduled, in progress...). */
	OPEN
}
