package com.salva.project.backend.config;

import java.util.List;

import org.springframework.web.method.support.HandlerMethodArgumentResolver;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebAuthConfig implements WebMvcConfigurer {

	private final AuthInterceptor authInterceptor;
	private final ViewerArgumentResolver viewerResolver;

	public WebAuthConfig(AuthInterceptor authInterceptor, ViewerArgumentResolver viewerResolver) {
		this.authInterceptor = authInterceptor;
		this.viewerResolver = viewerResolver;
	}

	@Override
	public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
		resolvers.add(viewerResolver);
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(authInterceptor)
			.addPathPatterns("/api/**")
			.excludePathPatterns("/api/auth/request", "/api/auth/verify-code");
	}
}
