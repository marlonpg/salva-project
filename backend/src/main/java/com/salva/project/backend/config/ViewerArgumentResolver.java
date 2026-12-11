package com.salva.project.backend.config;

import java.util.Set;

import org.springframework.core.MethodParameter;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.AccessService;
import com.salva.project.backend.api.Viewer;
import com.salva.project.backend.domain.Permission;

/** Lets controllers take a {@link Viewer} parameter, built from what {@link AuthInterceptor} checked. */
@Component
public class ViewerArgumentResolver implements HandlerMethodArgumentResolver {

	private final AccessService accessService;

	public ViewerArgumentResolver(AccessService accessService) {
		this.accessService = accessService;
	}

	@Override
	public boolean supportsParameter(MethodParameter parameter) {
		return parameter.getParameterType().equals(Viewer.class);
	}

	@Override
	@SuppressWarnings("unchecked")
	public Viewer resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer, NativeWebRequest request,
			WebDataBinderFactory binderFactory) {
		String email = (String) request.getAttribute(AuthInterceptor.USER_EMAIL, RequestAttributes.SCOPE_REQUEST);
		Set<Permission> permissions = (Set<Permission>) request.getAttribute(AuthInterceptor.USER_PERMISSIONS,
			RequestAttributes.SCOPE_REQUEST);
		if (email == null || permissions == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sessão inválida");
		}
		return new Viewer(email, permissions, accessService.personIdFor(email).orElse(null));
	}
}
