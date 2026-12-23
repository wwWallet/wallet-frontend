import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useSessionContext } from '@/context/SessionContext';
import Button from '../../components/Buttons/Button';

// Use hues opposite the wallet color, with neutral fallbacks for older browsers.
const cardAccent =
	'fill-lm-gray-600 supports-[color:hsl(from_red_h_s_l)]:fill-[hsl(from_var(--color-brand-base)_calc(h_+_185)_95%_61%)]';

const MissingPageIllustration = () => (
	<svg aria-hidden="true" viewBox="0 0 420 200" className="group w-full max-w-lg text-brand-dark dark:text-brand-light">
		<ellipse cx="210" cy="177" rx="68" ry="6" fill="currentColor" opacity=".12" />
		{[16, 300].map((x) => (
			<path
				key={x}
				transform={`translate(${x} 52)`}
				fill="currentColor"
				fillRule="evenodd"
				d="M62 0H94V68H107V92H94V114H66V92H0V70L49 0ZM66 25L35 68H66Z"
			/>
		))}

		<g transform="rotate(-6 210 110)">
			<rect x="139" y="61" width="138" height="99" rx="17" className="fill-brand-darker" />
			<g className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:-translate-y-2">
				<g transform="rotate(13 210 76)">
					<rect x="159" y="29" width="110" height="80" rx="12" className={cardAccent} />
					<rect
						x="159"
						y="25"
						width="110"
						height="80"
						rx="12"
						className="fill-lm-gray-300 supports-[color:hsl(from_red_h_s_l)]:fill-[hsl(from_var(--color-brand-base)_calc(h_+_185)_100%_75%)]"
					/>
					<g fill="#352a25">
						<ellipse cx="195" cy="51" rx="4" ry="6" />
						<ellipse cx="232" cy="51" rx="4" ry="6" />
						<ellipse cx="214" cy="62" rx="4" ry="5" />
					</g>
					<path
						d="M183 60h8m45 0h8"
						className="stroke-lm-gray-500 supports-[color:hsl(from_red_h_s_l)]:stroke-[hsl(from_var(--color-brand-base)_calc(h_+_170)_85%_64%)]"
						strokeWidth="5"
						strokeLinecap="round"
					/>
				</g>
			</g>
			<rect x="139" y="78" width="138" height="86" rx="16" className="fill-brand-dark" />
			<rect x="139" y="74" width="138" height="84" rx="16" className="fill-brand-base" />
			<rect
				x="147"
				y="82"
				width="122"
				height="68"
				rx="10"
				fill="none"
				stroke="white"
				strokeOpacity=".55"
				strokeDasharray="4 4"
			/>
			<rect x="234" y="101" width="50" height="31" rx="12" className="fill-brand-darker" />
			<circle cx="250" cy="116" r="6" fill="white" />
		</g>

		<path
			d="M282 21c3-13 24-9 19 3-2 5-10 4-11 11m-2 9v1"
			fill="none"
			stroke="currentColor"
			strokeWidth="5"
			strokeLinecap="round"
		/>
		<path
			d="M121 22q2 13 14 15-12 2-14 15-2-13-14-15 12-2 14-15M320 148q1 9 10 11-9 1-10 11-2-10-10-11 8-2 10-11"
			className={cardAccent}
		/>
	</svg>
);

const NotFound = () => {
	const navigate = useNavigate();
	const { isLoggedIn } = useSessionContext();
	const { t } = useTranslation();

	return (
		<main className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 text-center text-lm-gray-900 dark:text-dm-gray-100">
			<MissingPageIllustration />
			<h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">
				<span className="sr-only">404 — </span>
				{t('notFound.title')}
			</h1>
			<p className="mt-3 max-w-sm text-balance leading-relaxed text-lm-gray-800 dark:text-dm-gray-200">
				{t('notFound.message')}
			</p>
			<Button
				id={isLoggedIn ? 'navigate-home' : 'navigate-login'}
				onClick={() => navigate(isLoggedIn ? '/' : '/login')}
				variant="primary"
				size="lg"
				additionalClassName="mt-7"
			>
				<ArrowLeft size={18} aria-hidden="true" />
				{isLoggedIn ? t('notFound.homeButton') : t('notFound.loginButton')}
			</Button>
		</main>
	);
};

export default NotFound;
